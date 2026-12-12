use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Stat {
    #[serde(rename = "hp")]
    Hp,
    #[serde(rename = "atk")]
    Attack,
    #[serde(rename = "def")]
    Defense,
    #[serde(rename = "spa")]
    SpecialAttack,
    #[serde(rename = "spd")]
    SpecialDefense,
    #[serde(rename = "spe")]
    Speed,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct StatTable {
    pub hp: u16,
    #[serde(rename = "atk")]
    pub attack: u16,
    #[serde(rename = "def")]
    pub defense: u16,
    #[serde(rename = "spa")]
    pub special_attack: u16,
    #[serde(rename = "spd")]
    pub special_defense: u16,
    #[serde(rename = "spe")]
    pub speed: u16,
}

impl StatTable {
    #[must_use]
    pub fn uniform(value: u16) -> Self {
        Self {
            hp: value,
            attack: value,
            defense: value,
            special_attack: value,
            special_defense: value,
            speed: value,
        }
    }

    #[must_use]
    pub fn get(&self, stat: Stat) -> u16 {
        match stat {
            Stat::Hp => self.hp,
            Stat::Attack => self.attack,
            Stat::Defense => self.defense,
            Stat::SpecialAttack => self.special_attack,
            Stat::SpecialDefense => self.special_defense,
            Stat::Speed => self.speed,
        }
    }

    fn values(&self) -> [u16; 6] {
        [
            self.hp,
            self.attack,
            self.defense,
            self.special_attack,
            self.special_defense,
            self.speed,
        ]
    }

    #[must_use]
    pub fn total(&self) -> u32 {
        self.values().into_iter().map(u32::from).sum()
    }

    #[must_use]
    pub fn max(&self) -> u16 {
        self.values().into_iter().max().unwrap_or(0)
    }

    #[must_use]
    pub fn min(&self) -> u16 {
        self.values().into_iter().min().unwrap_or(0)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Nature {
    pub plus: Stat,
    pub minus: Stat,
}

pub const MAX_IV: u16 = 31;
pub const MAX_EV: u16 = 252;
pub const MAX_TOTAL_EVS: u32 = 510;

#[must_use]
pub fn calculate_stats(
    base: &StatTable,
    ivs: &StatTable,
    evs: &StatTable,
    level: u8,
    nature: Option<Nature>,
) -> StatTable {
    let level = u32::from(level);
    let core = |stat: Stat| {
        (2 * u32::from(base.get(stat)) + u32::from(ivs.get(stat)) + u32::from(evs.get(stat)) / 4)
            * level
            / 100
    };
    let other = |stat: Stat| {
        let mut value = core(stat) + 5;
        if let Some(nature) = nature
            && nature.plus != nature.minus
        {
            if nature.plus == stat {
                value = value * 110 / 100;
            } else if nature.minus == stat {
                value = value * 90 / 100;
            }
        }
        saturate_u16(value)
    };
    let hp = if base.hp == 1 {
        1
    } else {
        saturate_u16(core(Stat::Hp) + level + 10)
    };
    StatTable {
        hp,
        attack: other(Stat::Attack),
        defense: other(Stat::Defense),
        special_attack: other(Stat::SpecialAttack),
        special_defense: other(Stat::SpecialDefense),
        speed: other(Stat::Speed),
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum BoostStat {
    #[serde(rename = "atk")]
    Attack,
    #[serde(rename = "def")]
    Defense,
    #[serde(rename = "spa")]
    SpecialAttack,
    #[serde(rename = "spd")]
    SpecialDefense,
    #[serde(rename = "spe")]
    Speed,
    #[serde(rename = "accuracy")]
    Accuracy,
    #[serde(rename = "evasion")]
    Evasion,
}

impl BoostStat {
    pub const ALL: [Self; 7] = [
        Self::Attack,
        Self::Defense,
        Self::SpecialAttack,
        Self::SpecialDefense,
        Self::Speed,
        Self::Accuracy,
        Self::Evasion,
    ];
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Boosts {
    #[serde(rename = "atk")]
    pub attack: i8,
    #[serde(rename = "def")]
    pub defense: i8,
    #[serde(rename = "spa")]
    pub special_attack: i8,
    #[serde(rename = "spd")]
    pub special_defense: i8,
    #[serde(rename = "spe")]
    pub speed: i8,
    pub accuracy: i8,
    pub evasion: i8,
}

impl Boosts {
    pub const LIMIT: i8 = 6;

    fn slot(&mut self, stat: BoostStat) -> &mut i8 {
        match stat {
            BoostStat::Attack => &mut self.attack,
            BoostStat::Defense => &mut self.defense,
            BoostStat::SpecialAttack => &mut self.special_attack,
            BoostStat::SpecialDefense => &mut self.special_defense,
            BoostStat::Speed => &mut self.speed,
            BoostStat::Accuracy => &mut self.accuracy,
            BoostStat::Evasion => &mut self.evasion,
        }
    }

    #[must_use]
    pub fn get(&self, stat: BoostStat) -> i8 {
        match stat {
            BoostStat::Attack => self.attack,
            BoostStat::Defense => self.defense,
            BoostStat::SpecialAttack => self.special_attack,
            BoostStat::SpecialDefense => self.special_defense,
            BoostStat::Speed => self.speed,
            BoostStat::Accuracy => self.accuracy,
            BoostStat::Evasion => self.evasion,
        }
    }

    pub fn changes(&self) -> impl Iterator<Item = (BoostStat, i8)> + use<> {
        let boosts = *self;
        BoostStat::ALL
            .into_iter()
            .map(move |stat| (stat, boosts.get(stat)))
            .filter(|&(_, stages)| stages != 0)
    }

    #[must_use]
    pub fn is_empty(&self) -> bool {
        *self == Self::default()
    }

    pub fn apply(&mut self, stat: BoostStat, stages: i8) -> i8 {
        let slot = self.slot(stat);
        let current = *slot;
        *slot = current
            .saturating_add(stages)
            .clamp(-Self::LIMIT, Self::LIMIT);
        *slot - current
    }
}

#[must_use]
pub fn apply_stage(value: u16, stage: i8) -> u32 {
    let value = u32::from(value);
    let magnitude = u32::from(stage.unsigned_abs());
    if stage >= 0 {
        value * (2 + magnitude) / 2
    } else {
        value * 2 / (2 + magnitude)
    }
}

#[must_use]
pub fn apply_accuracy_stage(accuracy: u32, stage: i8) -> u32 {
    let magnitude = u32::from(stage.unsigned_abs());
    if stage >= 0 {
        accuracy * (3 + magnitude) / 3
    } else {
        accuracy * 3 / (3 + magnitude)
    }
}

pub const MODIFIER_SCALE: u32 = 4096;

#[must_use]
pub fn apply_modifier(value: u32, modifier: u32) -> u32 {
    if modifier == MODIFIER_SCALE {
        return value;
    }
    let product = u64::from(value) * u64::from(modifier) + u64::from(MODIFIER_SCALE / 2 - 1);
    saturate_u32(product / u64::from(MODIFIER_SCALE))
}

#[must_use]
pub fn chain_modifiers(modifiers: impl IntoIterator<Item = u32>) -> u32 {
    modifiers.into_iter().fold(MODIFIER_SCALE, |total, next| {
        let product = u64::from(total) * u64::from(next) + u64::from(MODIFIER_SCALE / 2);
        saturate_u32(product >> 12)
    })
}

pub(crate) fn saturate_u16(value: u32) -> u16 {
    u16::try_from(value).unwrap_or(u16::MAX)
}

pub(crate) fn saturate_u32(value: u64) -> u32 {
    u32::try_from(value).unwrap_or(u32::MAX)
}
