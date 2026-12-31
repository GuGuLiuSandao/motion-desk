//! Local metadata store. No Tauri, WebView or renderer dependencies.
use rusqlite::{Connection, params};
use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

pub struct Library(Connection);
pub type Tags = BTreeMap<u32, Vec<String>>;

impl Library {
    pub fn open(file: &Path) -> rusqlite::Result<Self> {
        let db = Connection::open(file)?;
        db.execute_batch(
            "CREATE TABLE IF NOT EXISTS clip_tags (
                asset TEXT NOT NULL,
                clip INTEGER NOT NULL CHECK (clip >= 0),
                label TEXT NOT NULL,
                PRIMARY KEY(asset,clip,label)
             ) WITHOUT ROWID;
             CREATE TABLE IF NOT EXISTS review_notes (
                asset TEXT NOT NULL,
                id TEXT NOT NULL,
                payload TEXT NOT NULL,
                PRIMARY KEY(asset,id)
             ) WITHOUT ROWID;",
        )?;
        Ok(Self(db))
    }

    pub fn notes(&self, asset: &str) -> rusqlite::Result<Vec<String>> {
        self.0
            .prepare("SELECT payload FROM review_notes WHERE asset=?1 ORDER BY id")?
            .query_map([asset], |row| row.get(0))?
            .collect()
    }

    // Only write the edited note. An update to a stale preview must never
    // replace the other notes attached to this file.
    pub fn write_note(
        &self,
        asset: &str,
        id: &str,
        payload: Option<&str>,
    ) -> rusqlite::Result<()> {
        if let Some(text) = payload {
            self.0.execute(
                "INSERT INTO review_notes(asset,id,payload) VALUES (?1,?2,?3)
                 ON CONFLICT(asset,id) DO UPDATE SET payload=excluded.payload",
                params![asset, id, text],
            )?;
        } else {
            self.0.execute(
                "DELETE FROM review_notes WHERE asset=?1 AND id=?2",
                params![asset, id],
            )?;
        }
        Ok(())
    }

    pub fn tags(&self, asset: &str) -> rusqlite::Result<Tags> {
        let mut statement = self
            .0
            .prepare("SELECT clip, label FROM clip_tags WHERE asset=?1 ORDER BY clip, label")?;
        let mut rows = statement.query([asset])?;
        let mut result = Tags::new();
        while let Some(row) = rows.next()? {
            result.entry(row.get(0)?).or_default().push(row.get(1)?);
        }
        Ok(result)
    }

    pub fn replace(&mut self, asset: &str, clip: u32, labels: &[String]) -> rusqlite::Result<()> {
        let tx = self.0.transaction()?;
        tx.execute(
            "DELETE FROM clip_tags WHERE asset=?1 AND clip=?2",
            params![asset, clip],
        )?;
        for label in labels
            .iter()
            .map(|s| s.trim())
            .filter(|s| !s.is_empty())
            .collect::<BTreeSet<_>>()
        {
            tx.execute(
                "INSERT INTO clip_tags (asset, clip, label) VALUES (?1,?2,?3)",
                params![asset, clip, label],
            )?;
        }
        tx.commit()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn replace_and_clear_only_one_clip() {
        let mut lib = Library::open(Path::new(":memory:")).unwrap();
        for (asset, clip) in [("x", 0), ("x", 1), ("y", 0)] {
            lib.replace(asset, clip, &[" 试用 ".into(), "试用".into(), "".into()])
                .unwrap();
        }
        lib.replace("x", 0, &["已审".into()]).unwrap();
        assert_eq!(lib.tags("x").unwrap()[&0], ["已审"]);
        lib.replace("x", 0, &[]).unwrap();
        assert!(!lib.tags("x").unwrap().contains_key(&0));
        assert_eq!(lib.tags("x").unwrap()[&1], ["试用"]);
        assert_eq!(lib.tags("y").unwrap()[&0], ["试用"]);
    }

    #[test]
    fn notes_survive_reopen_and_are_isolated_from_tags_and_revisions() {
        let dir = std::env::temp_dir().join(format!("motion-notes-{}", std::process::id()));
        std::fs::create_dir(&dir).unwrap();
        let path = dir.join("library.sqlite3");
        {
            let mut lib = Library::open(&path).unwrap();
            lib.replace("v1", 0, &["移动".into()]).unwrap();
            lib.write_note("v1", "a", Some("0.2s")).unwrap();
            lib.write_note("v1", "b", Some("0.7s")).unwrap();
            lib.write_note("v2", "a", Some("新版")).unwrap();
            lib.write_note("v1", "a", Some("起跳")).unwrap();
        }
        {
            let lib = Library::open(&path).unwrap();
            assert_eq!(lib.notes("v1").unwrap(), ["起跳", "0.7s"]);
            lib.write_note("v1", "a", None).unwrap();
            assert_eq!(lib.notes("v1").unwrap(), ["0.7s"]);
            assert_eq!(lib.notes("v2").unwrap(), ["新版"]);
            assert_eq!(lib.tags("v1").unwrap()[&0], ["移动"]);
        }
        std::fs::remove_file(path).unwrap();
        std::fs::remove_dir(dir).unwrap();
    }

    #[test]
    fn labels_survive_reopening() {
        let dir = std::env::temp_dir().join(format!("motion-desk-test-{}", std::process::id()));
        std::fs::create_dir(&dir).unwrap();
        let path = dir.join("library.sqlite3");
        Library::open(&path)
            .unwrap()
            .replace("demo", 3, &["落地".into()])
            .unwrap();
        assert_eq!(
            Library::open(&path).unwrap().tags("demo").unwrap()[&3],
            ["落地"]
        );
        std::fs::remove_file(path).unwrap();
        std::fs::remove_dir(dir).unwrap();
    }
}
