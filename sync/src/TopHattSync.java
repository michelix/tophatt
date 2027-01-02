// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// TopHatt-Sync: liest die Datenbank von Hattrick Organizer (nur lesend, über eine Kopie)
// und schreibt die Daten, die TopHatt braucht, als JSON-Datei.
// Aufruf: java -cp hsqldb.jar;TopHattSync.jar TopHattSync <HO-db-Ordner> <Ausgabedatei>

import java.io.IOException;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.sql.*;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.Comparator;
import java.util.stream.Stream;

public class TopHattSync {
  /** eigene Team-ID aus dem neuesten HRF-Stand */
  static final String OWN = "(SELECT TEAMID FROM BASICS WHERE HRF_ID=(SELECT MAX(HRF_ID) FROM BASICS))";

  public static void main(String[] args) throws Exception {
    Path dbDir = Paths.get(args.length > 0 ? args[0] : "db");
    Path out = Paths.get(args.length > 1 ? args[1] : "tophatt-data.json");
    if (!Files.exists(dbDir.resolve("database.script"))) {
      System.err.println("Keine HO-Datenbank gefunden in " + dbDir.toAbsolutePath());
      System.exit(2);
    }
    Path tmp = Files.createTempDirectory("tophatt-");
    try {
      // Kopie, damit ein laufendes HO nicht stört und die Original-DB nie verändert wird
      for (String f : new String[] {"database.properties", "database.script", "database.data", "database.log", "database.backup"}) {
        Path src = dbDir.resolve(f);
        if (Files.exists(src)) Files.copy(src, tmp.resolve(f), StandardCopyOption.REPLACE_EXISTING);
      }
      Class.forName("org.hsqldb.jdbc.JDBCDriver");
      // Nicht readonly öffnen: Läuft HO gerade, muss HSQLDB das mitkopierte database.log nachspielen und dafür
      // database.data vergrößern. Mit readonly=true hängt es dabei endlos. Geschrieben wird nur in die Kopie.
      String url = "jdbc:hsqldb:file:" + tmp.resolve("database").toAbsolutePath() + ";shutdown=true;hsqldb.lock_file=false";
      // erst in eine Nachbardatei schreiben und dann umbenennen: TopHatt sieht nie eine halb geschriebene Datei
      Path part = out.toAbsolutePath().resolveSibling(out.getFileName() + ".tmp");
      try (Connection c = DriverManager.getConnection(url, "sa", "");
           Writer w = Files.newBufferedWriter(part, StandardCharsets.UTF_8)) {
        w.write("{\n\"format\":1,\n\"generated\":" + q(LocalDateTime.now().toString().substring(0, 19)));
        section(w, c, "basics", "SELECT * FROM BASICS WHERE HRF_ID=(SELECT MAX(HRF_ID) FROM BASICS)");
        section(w, c, "hrf", "SELECT HRF_ID, DATUM FROM HRF ORDER BY DATUM");
        section(w, c, "matches", "SELECT MATCHID,MATCHTYP,MATCHDATE,HEIMID,HEIMNAME,GASTID,GASTNAME,HEIMTORE,GASTTORE,STATUS,AUFSTELLUNG,ISDERBY,ISNEUTRAL,WEATHERFORECAST,MATCHCONTEXTID,CUPLEVEL FROM MATCHESKURZINFO WHERE ISOBSOLETE=FALSE ORDER BY MATCHDATE");
        section(w, c, "leagues", "SELECT * FROM SPIELPLAN");
        section(w, c, "fixtures", "SELECT * FROM PAARUNG ORDER BY SAISON, SPIELTAG");
        section(w, c, "players", "SELECT HRF_ID,SPIELERID,DATUM,FIRSTNAME,NICKNAME,LASTNAME,AGE,AGEDAYS,KONDITION,FORM,TORWART,VERTEIDIGUNG,SPIELAUFBAU,FLUEGEL,TORSCHUSS,PASSPIEL,STANDARDS,"
            + "SUBTORWART,SUBVERTEIDIGUNG,SUBSPIELAUFBAU,SUBFLUEGEL,SUBTORSCHUSS,SUBPASSPIEL,SUBSTANDARDS,SUBFORM,SUBSTAMINA,ERFAHRUNG,FUEHRUNG,LOYALTY,HOMEGROWN,GEHALT,MARKTWERT,VERLETZT,GELBEKARTEN,ISPEZIALITAET,TRANSFERLISTED,LASTMATCHRATING,LASTMATCH_POSITIONCODE "
            + "FROM SPIELER ORDER BY DATUM, SPIELERID");
        // Bewertungen gespielter Spiele (eigene und vom Gegnercheck geladene Spiele der Gegner)
        section(w, c, "matchRatings", "SELECT MATCHID,MATCHTYP,SPIELDATUM,HEIMID,HEIMNAME,GASTID,GASTNAME,HEIMTORE,GASTTORE,"
            + "HEIMMIDFIELD,HEIMLEFTDEF,HEIMMIDDEF,HEIMRIGHTDEF,HEIMLEFTATT,HEIMMIDATT,HEIMRIGHTATT,HEIMTACTICTYPE,HEIMTACTICSKILL,HEIMEINSTELLUNG,HOMEFORMATION,"
            + "GASTMIDFIELD,GASTLEFTDEF,GASTMIDDEF,GASTRIGHTDEF,GASTLEFTATT,GASTMIDATT,GASTRIGHTATT,GASTTACTICTYPE,GASTTACTICSKILL,GASTEINSTELLUNG,AWAYFORMATION "
            + "FROM MATCHDETAILS WHERE MATCHTYP < 100 ORDER BY SPIELDATUM");
        // Aufstellungen der letzten 120 Tage (eigene und vom Gegnercheck geladene), für die Manndeckung
        section(w, c, "lineupPlayers", "SELECT l.MATCHID,l.TEAMID,l.SPIELERID,l.ROLEID,l.VNAME,l.NICKNAME,l.NAME,m.SPIELDATUM "
            + "FROM MATCHLINEUPPLAYER l JOIN MATCHDETAILS m ON m.MATCHID=l.MATCHID AND m.MATCHTYP=l.MATCHTYP "
            + "WHERE l.ROLEID BETWEEN 100 AND 113 AND m.SPIELDATUM > CURRENT_TIMESTAMP - INTERVAL '120' DAY ORDER BY m.SPIELDATUM DESC");
        // Einsätze eigener Spieler mit Sternen und Startposition (letztes Jahr), für „Letzte Spiele“ auf der Spielerkarte
        section(w, c, "playerMatches", "SELECT l.MATCHID,l.MATCHTYP,l.SPIELERID,l.ROLEID,l.RATING,l.RATINGSTARSENDOFMATCH,l.STARTPOSITION "
            + "FROM MATCHLINEUPPLAYER l JOIN MATCHDETAILS m ON m.MATCHID=l.MATCHID AND m.MATCHTYP=l.MATCHTYP "
            + "WHERE l.TEAMID=" + OWN + " AND (l.ROLEID BETWEEN 100 AND 113 OR l.ROLEID BETWEEN 19 AND 21) "
            + "AND m.SPIELDATUM > CURRENT_TIMESTAMP - INTERVAL '365' DAY ORDER BY m.SPIELDATUM DESC");
        // Ereignisse eigener Spiele: Tore (100–199), Chancen (200–299), bester/schwächster Spieler (41/42),
        // Verletzungen (90–96), Wechsel (350–352, 424) und Karten (510–514); ohne Texte
        section(w, c, "matchEvents", "SELECT h.MATCHID,h.MATCHTYP,h.EVENT_INDEX,h.MINUTE,h.MATCH_EVENT_ID,h.TEAMID,h.SPIELERID,h.GEHILFEID "
            + "FROM MATCHHIGHLIGHTS h JOIN MATCHDETAILS m ON m.MATCHID=h.MATCHID AND m.MATCHTYP=h.MATCHTYP "
            + "WHERE (m.HEIMID=" + OWN + " OR m.GASTID=" + OWN + ") AND m.SPIELDATUM > CURRENT_TIMESTAMP - INTERVAL '365' DAY "
            + "AND (h.MATCH_EVENT_ID BETWEEN 90 AND 299 OR h.MATCH_EVENT_ID IN (41,42,424) OR h.MATCH_EVENT_ID BETWEEN 350 AND 352 "
            + "OR h.MATCH_EVENT_ID BETWEEN 510 AND 514) ORDER BY h.MATCHID, h.EVENT_INDEX");
        // Stadion: Auslastung je Heimspiel, Kapazität und Fanclub je HRF (für die Seite „Stadion“)
        section(w, c, "arenaMatches", "SELECT d.MATCHID,d.MATCHTYP,d.SPIELDATUM,d.GASTNAME,d.ZUSCHAUER,d.SOLDTERRACES,d.SOLDBASIC,d.SOLDROOF,d.SOLDVIP,k.ISNEUTRAL,r.FANCLUBSIZE "
            + "FROM MATCHDETAILS d LEFT JOIN MATCHESKURZINFO k ON k.MATCHID=d.MATCHID AND k.MATCHTYP=d.MATCHTYP AND k.ISOBSOLETE=FALSE "
            + "LEFT JOIN MATCHTEAMRATING r ON r.MATCHID=d.MATCHID AND r.MATCHTYP=d.MATCHTYP AND r.TEAMID=d.HEIMID "
            + "WHERE d.HEIMID=" + OWN + " ORDER BY d.SPIELDATUM");
        section(w, c, "arenaHistory", "SELECT h.DATUM,s.ANZSTEH,s.ANZSITZ,s.ANZDACH,s.ANZLOGEN FROM STADION s JOIN HRF h ON h.HRF_ID=s.HRF_ID ORDER BY h.DATUM");
        section(w, c, "fanHistory", "SELECT h.DATUM,v.FANS FROM VEREIN v JOIN HRF h ON h.HRF_ID=v.HRF_ID ORDER BY h.DATUM");
        section(w, c, "training", "SELECT * FROM TRAINING ORDER BY TRAINING_DATE");
        section(w, c, "futureTraining", "SELECT * FROM FUTURETRAINING ORDER BY TRAINING_DATE");
        // Käufe und Verkäufe des Vereins (HO lädt sie mit „Daten herunterladen“)
        section(w, c, "transfers", "SELECT TRANSFERID,DATE,SEASON,WEEK,PLAYERID,PLAYERNAME,BUYERID,BUYERNAME,SELLERID,SELLERNAME,PRICE,TSI FROM TRANSFER ORDER BY DATE");
        // Jugend: alle Jugendspiele je Spieler (HO speichert je Download nur das letzte), Top-3 und Scout-Kommentare
        section(w, c, "youthMatches", "SELECT DISTINCT ID,YOUTHMATCHID,YOUTHMATCHDATE,POSITIONCODE,PLAYEDMINUTES,RATING FROM YOUTHPLAYER "
            + "WHERE YOUTHMATCHID IS NOT NULL AND RATING IS NOT NULL ORDER BY ID, YOUTHMATCHDATE");
        section(w, c, "youthTop3", "SELECT ID,KEEPERTOP3,DEFENDERTOP3,PLAYMAKERTOP3,WINGERTOP3,PASSINGTOP3,SCORERTOP3,SETPIECESTOP3 FROM YOUTHPLAYER "
            + "WHERE HRF_ID=(SELECT MAX(HRF_ID) FROM YOUTHPLAYER)");
        section(w, c, "youthTraining", "SELECT MATCHID,MATCHTYP,TRAINING1,TRAINING2 FROM YOUTHTRAINING");
        section(w, c, "youthScout", "SELECT YOUTHPLAYER_ID,TYPE,SKILLTYPE,SKILLLEVEL FROM YOUTHSCOUTCOMMENT");
        // Spezialität, die HO kennt (aus Jugendspielen); die HRF schreibt dort oft 0
        section(w, c, "youthSpecialty", "SELECT ID, MAX(SPECIALTY) AS SPECIALTY FROM YOUTHPLAYER WHERE SPECIALTY > 0 GROUP BY ID");
        avatars(w, dbDir.toAbsolutePath().getParent().resolve("img").resolve("playersAvatar"));
        w.write("\n}\n");
      }
      try {
        Files.move(part, out, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
      } catch (AtomicMoveNotSupportedException e) {
        Files.move(part, out, StandardCopyOption.REPLACE_EXISTING);
      }
      System.out.println("TopHatt-Daten geschrieben: " + out.toAbsolutePath());
    } finally {
      try (Stream<Path> s = Files.walk(tmp)) {
        s.sorted(Comparator.reverseOrder()).forEach(p -> p.toFile().delete());
      } catch (IOException ignored) {
      }
    }
  }

  static void section(Writer w, Connection c, String name, String sql) throws IOException {
    w.write(",\n" + q(name) + ":[");
    try (Statement st = c.createStatement(); ResultSet r = st.executeQuery(sql)) {
      ResultSetMetaData m = r.getMetaData();
      boolean first = true;
      while (r.next()) {
        w.write(first ? "\n{" : ",\n{");
        first = false;
        for (int i = 1; i <= m.getColumnCount(); i++) {
          if (i > 1) w.write(",");
          w.write(q(m.getColumnLabel(i).toLowerCase()) + ":" + value(r, i, m.getColumnType(i)));
        }
        w.write("}");
      }
    } catch (SQLException e) {
      // Tabelle fehlt in älteren HO-Versionen: leer lassen
      System.err.println("Hinweis: " + name + " nicht lesbar: " + e.getMessage());
    }
    w.write("]");
  }

  /** Spielerbilder, die HO unter img/playersAvatar/<SpielerID>.png ablegt (nur lokal, nie ins Repo) */
  static void avatars(Writer w, Path dir) throws IOException {
    w.write(",\n" + q("avatars") + ":[");
    if (Files.isDirectory(dir)) {
      boolean first = true;
      try (DirectoryStream<Path> ds = Files.newDirectoryStream(dir, "*.png")) {
        for (Path f : ds) {
          String id = f.getFileName().toString().replace(".png", "");
          if (!id.matches("\\d+") || Files.size(f) > 200_000) continue;
          w.write((first ? "\n{" : ",\n{") + q("spielerid") + ":" + id + "," + q("png") + ":" + q(Base64.getEncoder().encodeToString(Files.readAllBytes(f))) + "}");
          first = false;
        }
      }
    }
    w.write("]");
  }

  static String value(ResultSet r, int i, int type) throws SQLException {
    Object o = r.getObject(i);
    if (o == null) return "null";
    switch (type) {
      case Types.INTEGER: case Types.SMALLINT: case Types.TINYINT: case Types.BIGINT:
      case Types.DOUBLE: case Types.FLOAT: case Types.REAL: case Types.DECIMAL: case Types.NUMERIC:
        double d = r.getDouble(i);
        if (Double.isNaN(d) || Double.isInfinite(d)) return "null";
        return d == Math.rint(d) && Math.abs(d) < 1e15 ? Long.toString((long) d) : Double.toString(d);
      case Types.BOOLEAN: case Types.BIT:
        return Boolean.toString(r.getBoolean(i));
      case Types.TIMESTAMP: case Types.DATE:
        String t = r.getString(i);
        return q(t.length() > 19 ? t.substring(0, 19) : t);
      default:
        return q(r.getString(i));
    }
  }

  static String q(String s) {
    StringBuilder b = new StringBuilder("\"");
    for (char ch : s.toCharArray()) {
      switch (ch) {
        case '"': b.append("\\\""); break;
        case '\\': b.append("\\\\"); break;
        case '\n': b.append("\\n"); break;
        case '\r': b.append("\\r"); break;
        case '\t': b.append("\\t"); break;
        default:
          if (ch < 0x20) b.append(String.format("\\u%04x", (int) ch)); else b.append(ch);
      }
    }
    return b.append('"').toString();
  }
}
