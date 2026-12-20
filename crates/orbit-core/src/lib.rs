pub mod index;
pub mod rank;
pub mod url;

pub use index::{Index, IndexDoc};
pub use rank::{build_suggestions, fold_text, fuzzy_score, Suggestion, SuggestionKind, SuggestionSource};
pub use url::{
    internal_url, is_internal_url, normalize_input, parse_internal_url, pretty_url, HostOf, InternalPage,
    ParsedInput, ParsedInputKind,
};
