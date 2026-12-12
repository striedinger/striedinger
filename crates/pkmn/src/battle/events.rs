use serde::{Deserialize, Serialize};

use super::state::{Position, SideId, TeraType};
use crate::dex::{
    AbilityId, ItemId, MoveId, PseudoWeatherId, SideConditionId, SpeciesId, Status, TerrainId,
    VolatileStatus, WeatherId,
};
use crate::stats::BoostStat;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(
    tag = "event",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum Event {
    Turn {
        turn: u32,
    },
    Switch {
        pokemon: Position,
        slot: usize,
        species: SpeciesId,
        hp: u16,
        max_hp: u16,
    },
    Swap {
        pokemon: Position,
        to: Position,
    },
    Center,
    Move {
        pokemon: Position,
        move_id: MoveId,
    },
    Cant {
        pokemon: Position,
        reason: CantReason,
    },
    Miss {
        pokemon: Position,
    },
    Fail {
        pokemon: Position,
    },
    Immune {
        pokemon: Position,
    },
    Crit {
        pokemon: Position,
    },
    SuperEffective {
        pokemon: Position,
    },
    Resisted {
        pokemon: Position,
    },
    Damage {
        pokemon: Position,
        amount: u16,
        hp: u16,
        from: DamageSource,
    },
    Heal {
        pokemon: Position,
        amount: u16,
        hp: u16,
        from: HealSource,
    },
    HitCount {
        hits: u8,
    },
    Status {
        pokemon: Position,
        status: Status,
    },
    CureStatus {
        pokemon: Position,
        status: Status,
    },
    Start {
        pokemon: Position,
        volatile: VolatileStatus,
    },
    Activate {
        pokemon: Position,
        volatile: VolatileStatus,
    },
    End {
        pokemon: Position,
        volatile: VolatileStatus,
    },
    Boost {
        pokemon: Position,
        stat: BoostStat,
        stages: i8,
    },
    Weather {
        weather: Option<WeatherId>,
    },
    Prepare {
        pokemon: Position,
        move_id: MoveId,
    },
    Terrain {
        terrain: Option<TerrainId>,
    },
    PseudoWeatherStart {
        pseudo_weather: PseudoWeatherId,
    },
    PseudoWeatherEnd {
        pseudo_weather: PseudoWeatherId,
    },
    Terastallize {
        pokemon: Position,
        tera_type: TeraType,
    },
    SideActivate {
        side: SideId,
        condition: SideConditionId,
    },
    SideStart {
        side: SideId,
        condition: SideConditionId,
    },
    SideEnd {
        side: SideId,
        condition: SideConditionId,
    },
    Ability {
        pokemon: Position,
        ability: AbilityId,
    },
    Item {
        pokemon: Position,
        item: ItemId,
    },
    EndItem {
        pokemon: Position,
        item: ItemId,
    },
    Faint {
        pokemon: Position,
    },
    Win {
        side: SideId,
    },
    Tie,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Effect {
    Ability(AbilityId),
    Item(ItemId),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CantReason {
    Sleep,
    Freeze,
    Paralysis,
    Flinch,
    Taunt,
    Disable,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DamageSource {
    Move,
    Recoil,
    Confusion,
    Status(Status),
    Weather(WeatherId),
    Hazard(SideConditionId),
    Substitute,
    Effect(Effect),
    LeechSeed,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum HealSource {
    Drain,
    Move,
    Terrain(TerrainId),
    Effect(Effect),
    LeechSeed,
}
