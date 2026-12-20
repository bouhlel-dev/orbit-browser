use crate::rank::fold_text;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/// A small in-memory document index for local history/bookmark/title search.
/// This is the M2 seed; it can be swapped for a persistent index later.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Index {
    docs: Vec<IndexDoc>,
    postings: HashMap<String, Vec<u32>>, // token -> doc ids
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IndexDoc {
    pub id: u32,
    pub url: String,
    pub title: String,
    #[serde(default)]
    pub kind: String,
}

impl Index {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn len(&self) -> usize {
        self.docs.len()
    }

    pub fn is_empty(&self) -> bool {
        self.docs.is_empty()
    }

    pub fn clear(&mut self) {
        self.docs.clear();
        self.postings.clear();
    }

    pub fn add(&mut self, url: String, title: String, kind: String) -> u32 {
        let id = self.docs.len() as u32;
        let doc = IndexDoc { id, url: url.clone(), title: title.clone(), kind };
        for token in tokenize(&title).into_iter().chain(tokenize(&url)) {
            let entry = self.postings.entry(token).or_default();
            if entry.last().copied() != Some(id) {
                entry.push(id);
            }
        }
        self.docs.push(doc);
        id
    }

    /// Return doc ids matching all query tokens (AND, prefix match), ordered by
    /// id desc as a cheap recency proxy when ids are insertion-ordered.
    pub fn search(&self, query: &str, limit: usize) -> Vec<&IndexDoc> {
        let tokens = tokenize(query);
        if tokens.is_empty() {
            return Vec::new();
        }

        let mut per_token: Vec<Vec<u32>> = Vec::with_capacity(tokens.len());
        for t in &tokens {
            let mut ids: Vec<u32> = Vec::new();
            if let Some(list) = self.postings.get(t) {
                ids.extend_from_slice(list);
            }
            // Prefix match for the last/partial token case (e.g. "git" -> "github")
            for (key, list) in &self.postings {
                if key.starts_with(t.as_str()) && key != t {
                    ids.extend_from_slice(list);
                }
            }
            if ids.is_empty() {
                return Vec::new();
            }
            ids.sort_unstable();
            ids.dedup();
            per_token.push(ids);
        }

        per_token.sort_by_key(|l| l.len());
        let mut result: Vec<u32> = per_token[0].clone();
        for list in per_token.iter().skip(1) {
            result.retain(|id| list.binary_search(id).is_ok());
            if result.is_empty() {
                break;
            }
        }
        result.sort_by(|a, b| b.cmp(a));
        result.truncate(limit);
        result
            .into_iter()
            .filter_map(|id| self.docs.get(id as usize))
            .collect()
    }
}

fn tokenize(text: &str) -> Vec<String> {
    let folded = fold_text(text);
    let mut out: Vec<String> = folded
        .split(|c: char| !c.is_alphanumeric())
        .filter(|t| !t.is_empty() && t.chars().count() >= 2)
        .map(|t| t.to_string())
        .collect();
    out.sort();
    out.dedup();
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn indexes_and_searches() {
        let mut idx = Index::new();
        idx.add("https://github.com".into(), "GitHub".into(), "history".into());
        idx.add("https://example.com".into(), "Example".into(), "bookmark".into());
        let hits = idx.search("git", 10);
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].url, "https://github.com");
    }

    #[test]
    fn and_query() {
        let mut idx = Index::new();
        idx.add("https://rust-lang.org".into(), "Rust Programming Language".into(), "history".into());
        idx.add("https://example.com/rust".into(), "Example".into(), "history".into());
        let hits = idx.search("rust programming", 10);
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].url, "https://rust-lang.org");
    }
}
