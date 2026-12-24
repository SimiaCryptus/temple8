use regex::Regex;
use serde::{Deserialize, Serialize};
use std::sync::OnceLock;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum SemanticFormat {
    Date,
    DateTime,
    Email,
    Uri,
    Uuid,
    Currency,
    Percent,
}

impl SemanticFormat {
    pub fn as_str(&self) -> &'static str {
        match self {
            SemanticFormat::Date => "date",
            SemanticFormat::DateTime => "date-time",
            SemanticFormat::Email => "email",
            SemanticFormat::Uri => "uri",
            SemanticFormat::Uuid => "uuid",
            SemanticFormat::Currency => "currency",
            SemanticFormat::Percent => "percent",
        }
    }
}

pub fn detect_semantic_format(s: &str) -> Option<SemanticFormat> {
    let trimmed = s.trim();
    if trimmed.is_empty() || trimmed.len() > 256 {
        return None;
    }

    static RE_DATE: OnceLock<Regex> = OnceLock::new();
    static RE_DATETIME: OnceLock<Regex> = OnceLock::new();
    static RE_EMAIL: OnceLock<Regex> = OnceLock::new();
    static RE_URI: OnceLock<Regex> = OnceLock::new();
    static RE_UUID: OnceLock<Regex> = OnceLock::new();
    static RE_CURRENCY: OnceLock<Regex> = OnceLock::new();
    static RE_PERCENT: OnceLock<Regex> = OnceLock::new();

    if RE_DATE
        .get_or_init(|| Regex::new(r"^\d{4}-\d{2}-\d{2}$").unwrap())
        .is_match(trimmed)
    {
        return Some(SemanticFormat::Date);
    }
    if RE_DATETIME
        .get_or_init(|| {
            Regex::new(r"^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$")
                .unwrap()
        })
        .is_match(trimmed)
    {
        return Some(SemanticFormat::DateTime);
    }
    if RE_UUID
        .get_or_init(|| {
            Regex::new(
                r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$",
            )
            .unwrap()
        })
        .is_match(trimmed)
    {
        return Some(SemanticFormat::Uuid);
    }
    if RE_URI
        .get_or_init(|| Regex::new(r"^https?://[^\s]+$").unwrap())
        .is_match(trimmed)
    {
        return Some(SemanticFormat::Uri);
    }
    if RE_EMAIL
        .get_or_init(|| Regex::new(r"^[^@\s]+@[^@\s]+\.[^@\s]+$").unwrap())
        .is_match(trimmed)
    {
        return Some(SemanticFormat::Email);
    }
    if RE_CURRENCY
        .get_or_init(|| Regex::new(r"^-?[$€£¥]\s?\d{1,3}(,\d{3})*(\.\d+)?$").unwrap())
        .is_match(trimmed)
    {
        return Some(SemanticFormat::Currency);
    }
    if RE_PERCENT
        .get_or_init(|| Regex::new(r"^-?\d+(\.\d+)?%$").unwrap())
        .is_match(trimmed)
    {
        return Some(SemanticFormat::Percent);
    }
    None
}
