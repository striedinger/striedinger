pub mod battle;
pub mod dex;
pub mod prng;
pub mod stats;

pub use battle::{
    Battle, BattleState, Choice, Event, GameType, Outcome, PokemonSet, Position, Request, SideId,
};
pub use dex::{Dex, DexSource};

pub const SAMPLE_DEX_JSON: &str = include_str!("../data/sample.json");
