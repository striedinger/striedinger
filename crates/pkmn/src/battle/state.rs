use serde::{Deserialize, Serialize};

use crate::dex::{
    AbilityId, Dex, HandlerMask, ItemId, MoveCategory, MoveId, PseudoWeatherId, SideConditionId,
    SpeciesId, Status, TerrainId, TypeId, WeatherId,
};
use crate::prng::Prng;
use crate::stats::{Boosts, StatTable};

pub const MAX_ACTIVE: usize = 3;
pub const MAX_POSITIONS: usize = 2 * MAX_ACTIVE;
pub const MAX_SIDES: usize = 4;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SideId {
    P1,
    P2,
    P3,
    P4,
}

impl SideId {
    pub const BOTH: [Self; 2] = [Self::P1, Self::P2];
    pub const ALL: [Self; MAX_SIDES] = [Self::P1, Self::P2, Self::P3, Self::P4];

    #[must_use]
    pub const fn index(self) -> usize {
        self as usize
    }

    #[must_use]
    pub const fn id(self) -> &'static str {
        match self {
            Self::P1 => "p1",
            Self::P2 => "p2",
            Self::P3 => "p3",
            Self::P4 => "p4",
        }
    }

    #[must_use]
    pub fn foe(self) -> Self {
        match self {
            Self::P1 => Self::P2,
            Self::P2 => Self::P1,
            Self::P3 => Self::P4,
            Self::P4 => Self::P3,
        }
    }

    const fn half(self) -> usize {
        self.index() % 2
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StatusState {
    pub time: u8,
    pub stage: u8,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Volatiles {
    pub confusion: Option<u8>,
    pub flinch: bool,
    pub choice_lock: Option<u8>,
    pub protect: bool,
    pub stall: Option<Stall>,
    pub substitute: Option<u16>,
    pub locked_move: Option<LockedMove>,
    pub charging: Option<MoveId>,
    #[serde(default)]
    pub two_turn_move: u8,
    #[serde(default)]
    pub last_target: Option<i8>,
    #[serde(default)]
    pub charge_target: Option<i8>,
    #[serde(default)]
    pub follow_me: bool,
    #[serde(default)]
    pub helping_hand: u8,
    #[serde(default)]
    pub leech_seed: Option<Position>,
    #[serde(default)]
    pub taunt: Option<u8>,
    #[serde(default)]
    pub encore: Option<MoveRestriction>,
    #[serde(default)]
    pub disable: Option<MoveRestriction>,
    #[serde(default)]
    pub last_move: Option<MoveId>,
    #[serde(default)]
    pub struggle_lock: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MoveRestriction {
    pub move_id: MoveId,
    pub duration: u8,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LockedMove {
    pub move_id: MoveId,
    pub true_duration: u8,
    pub duration: u8,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Stall {
    pub counter: u16,
    pub duration: u8,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SideConditionState {
    pub id: SideConditionId,
    pub layers: u8,
    pub duration: Option<u8>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PausedAction {
    pub position: Position,
    pub action: QueuedAction,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum QueuedAction {
    Switch(usize),
    Shift,
    Move {
        slot: Option<usize>,
        target: Option<i8>,
        #[serde(rename = "move")]
        move_id: MoveId,
    },
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum GameType {
    #[default]
    Singles,
    Doubles,
    Triples,
    #[serde(rename = "freeforall")]
    FreeForAll,
}

impl GameType {
    #[must_use]
    pub const fn active_per_side(self) -> usize {
        match self {
            Self::Singles | Self::FreeForAll => 1,
            Self::Doubles => 2,
            Self::Triples => 3,
        }
    }

    #[must_use]
    pub const fn active_per_half(self) -> usize {
        match self {
            Self::FreeForAll => 2,
            other => other.active_per_side(),
        }
    }

    #[must_use]
    pub const fn side_count(self) -> usize {
        match self {
            Self::FreeForAll => MAX_SIDES,
            _ => 2,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Position {
    pub side: SideId,
    pub index: u8,
}

impl Position {
    pub const ALL: [Self; MAX_POSITIONS] = [
        Self::new(SideId::P1, 0),
        Self::new(SideId::P1, 1),
        Self::new(SideId::P1, 2),
        Self::new(SideId::P2, 0),
        Self::new(SideId::P2, 1),
        Self::new(SideId::P2, 2),
    ];

    #[must_use]
    pub const fn new(side: SideId, index: u8) -> Self {
        Self { side, index }
    }

    #[must_use]
    pub const fn flat(self) -> usize {
        self.side.half() * MAX_ACTIVE + self.side.index() / 2 + self.index as usize
    }

    #[must_use]
    pub fn target_location(self, target: Self) -> i8 {
        let place =
            i8::try_from(target.side.index() / 2 + usize::from(target.index)).unwrap_or(0) + 1;
        if target.side.half() == self.side.half() {
            -place
        } else {
            place
        }
    }

    #[must_use]
    pub const fn is_adjacent(self, other: Self, per_side: usize) -> bool {
        let (mine, theirs) = (self.index as usize, other.index as usize);
        if self.side.index() == other.side.index() {
            mine.abs_diff(theirs) == 1
        } else {
            (mine + theirs + 1).abs_diff(per_side) <= 1
        }
    }

    #[must_use]
    pub fn from_target_location(self, location: i8, game_type: GameType) -> Option<Self> {
        let place = location.unsigned_abs().checked_sub(1)?;
        let half = if location > 0 {
            1 - self.side.half()
        } else {
            self.side.half()
        };
        if game_type == GameType::FreeForAll {
            let side = *SideId::ALL.get(half + 2 * usize::from(place))?;
            Some(Self::new(side, 0))
        } else {
            Some(Self::new(SideId::BOTH[half], place))
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Positions {
    items: [Position; MAX_POSITIONS],
    len: usize,
}

impl Positions {
    #[must_use]
    pub fn new() -> Self {
        Self {
            items: [Position::from(SideId::P1); MAX_POSITIONS],
            len: 0,
        }
    }

    pub fn push(&mut self, position: Position) {
        if let Some(item) = self.items.get_mut(self.len) {
            *item = position;
            self.len += 1;
        }
    }

    pub(crate) fn as_mut_slice(&mut self) -> &mut [Position] {
        &mut self.items[..self.len]
    }

    #[must_use]
    pub fn as_slice(&self) -> &[Position] {
        &self.items[..self.len]
    }

    pub fn iter(&self) -> impl Iterator<Item = Position> + use<> {
        let Self { items, len } = *self;
        items.into_iter().take(len)
    }

    #[must_use]
    pub fn len(&self) -> usize {
        self.len
    }

    #[must_use]
    pub fn first(&self) -> Option<Position> {
        self.iter().next()
    }
}

impl FromIterator<Position> for Positions {
    fn from_iter<I: IntoIterator<Item = Position>>(positions: I) -> Self {
        let mut list = Self::new();
        for position in positions {
            list.push(position);
        }
        list
    }
}

impl Default for Positions {
    fn default() -> Self {
        Self::new()
    }
}

impl IntoIterator for Positions {
    type Item = Position;
    type IntoIter = std::iter::Take<std::array::IntoIter<Position, MAX_POSITIONS>>;

    fn into_iter(self) -> Self::IntoIter {
        self.items.into_iter().take(self.len)
    }
}

impl From<SideId> for Position {
    fn from(side: SideId) -> Self {
        Self::new(side, 0)
    }
}

impl std::fmt::Display for Position {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let letter = char::from(b'a' + self.index);
        write!(formatter, "{}{letter}", self.side.id())
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MoveSlot {
    pub id: MoveId,
    pub pp: u8,
    pub max_pp: u8,
}

pub const MAX_MOVES: usize = 4;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Pokemon {
    pub species: SpeciesId,
    pub level: u8,
    pub primary_type: TypeId,
    pub secondary_type: Option<TypeId>,
    pub stats: StatTable,
    pub hp: u16,
    pub move_slots: [Option<MoveSlot>; MAX_MOVES],
    pub ability: Option<AbilityId>,
    pub item: Option<ItemId>,
    pub status: Option<Status>,
    pub status_state: StatusState,
    pub boosts: Boosts,
    pub volatiles: Volatiles,
    pub active_turns: u16,
    #[serde(default)]
    pub switched_in: u32,
    #[serde(default)]
    pub speed: u32,
    pub tera_type: TeraType,
    pub terastallized: bool,
    #[serde(default)]
    pub stellar_boosted_types: u32,
    #[serde(skip)]
    pub(crate) mask: HandlerMask,
}

fn stellar_bit(type_id: TypeId) -> u32 {
    1_u32.checked_shl(u32::from(type_id.0)).unwrap_or(0)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TeraType {
    Type(TypeId),
    Stellar,
}

impl Pokemon {
    #[must_use]
    pub fn max_hp(&self) -> u16 {
        self.stats.hp
    }

    #[must_use]
    pub fn is_fainted(&self) -> bool {
        self.hp == 0
    }

    pub fn types(&self) -> impl Iterator<Item = TypeId> + use<> {
        let (primary, secondary) = match (self.terastallized, self.tera_type) {
            (true, TeraType::Type(tera_type)) => (tera_type, None),
            _ => (self.primary_type, self.secondary_type),
        };
        std::iter::once(primary).chain(secondary)
    }

    #[must_use]
    pub fn is_stellar_boosted(&self, type_id: TypeId) -> bool {
        self.stellar_boosted_types & stellar_bit(type_id) != 0
    }

    pub fn mark_stellar_boosted(&mut self, type_id: TypeId) {
        self.stellar_boosted_types |= stellar_bit(type_id);
    }

    #[must_use]
    pub fn has_type(&self, type_id: TypeId) -> bool {
        self.types().any(|current| current == type_id)
    }

    #[must_use]
    pub fn has_original_type(&self, type_id: TypeId) -> bool {
        self.primary_type == type_id || self.secondary_type == Some(type_id)
    }

    #[must_use]
    pub fn locked_slot(&self) -> Option<usize> {
        let forced = self.forced_move()?;
        Some(
            self.moves()
                .find(|(_, move_slot)| move_slot.id == forced)
                .map_or(0, |(slot, _)| slot),
        )
    }

    #[must_use]
    pub fn forced_move(&self) -> Option<MoveId> {
        self.volatiles
            .locked_move
            .map(|locked| locked.move_id)
            .or(self.volatiles.charging)
    }

    pub fn moves(&self) -> impl Iterator<Item = (usize, &MoveSlot)> {
        self.move_slots
            .iter()
            .enumerate()
            .filter_map(|(slot, move_slot)| move_slot.as_ref().map(|move_slot| (slot, move_slot)))
    }

    #[must_use]
    pub fn handler_mask(&self, dex: &Dex) -> HandlerMask {
        Self::mask_of(dex, self.ability, self.item)
    }

    pub(crate) fn with_mask(mut self, dex: &Dex) -> Self {
        self.refresh_mask(dex);
        self
    }

    pub(crate) fn refresh_mask(&mut self, dex: &Dex) {
        self.mask = Self::mask_of(dex, self.ability, self.item);
    }

    fn mask_of(dex: &Dex, ability: Option<AbilityId>, item: Option<ItemId>) -> HandlerMask {
        let ability = ability.map_or(HandlerMask::default(), |id| dex.ability(id).mask);
        let item = item.map_or(HandlerMask::default(), |id| dex.item(id).mask);
        ability.union(item)
    }

    fn disables_status_moves(&self, dex: &Dex) -> bool {
        self.handler_mask(dex)
            .intersects(HandlerMask::DISABLE_STATUS_MOVES)
    }

    fn slot_selectable(&self, dex: &Dex, slot: usize, disables_status: bool) -> bool {
        let Some(move_slot) = self.move_slots.get(slot).copied().flatten() else {
            return false;
        };
        let volatiles = &self.volatiles;
        let locked_out = volatiles
            .choice_lock
            .is_some_and(|locked| usize::from(locked) != slot);
        let encored_out = volatiles.encore.is_some_and(|encore| {
            encore.move_id != move_slot.id
                && self.moves().any(|(_, known)| known.id == encore.move_id)
        });
        let disabled = volatiles
            .disable
            .is_some_and(|disable| disable.move_id == move_slot.id);
        let status = dex.move_data(move_slot.id).category == MoveCategory::Status;
        move_slot.pp > 0
            && !locked_out
            && !encored_out
            && !disabled
            && !((disables_status || volatiles.taunt.is_some()) && status)
    }

    #[must_use]
    pub fn can_select_move(&self, dex: &Dex, slot: usize) -> bool {
        match self.locked_slot() {
            Some(locked) => locked == slot,
            None => self.slot_selectable(dex, slot, self.disables_status_moves(dex)),
        }
    }

    #[must_use]
    pub fn selectable_moves(&self, dex: &Dex) -> u8 {
        if let Some(slot) = self.locked_slot() {
            return 1 << slot;
        }
        let disables_status = self.disables_status_moves(dex);
        (0..MAX_MOVES)
            .filter(|&slot| self.slot_selectable(dex, slot, disables_status))
            .fold(0, |slots, slot| slots | 1 << slot)
    }

    #[must_use]
    pub fn choosable_moves(&self, dex: &Dex) -> u8 {
        match self.selectable_moves(dex) {
            0 => 1,
            slots => slots,
        }
    }

    #[must_use]
    pub fn must_struggle(&self, dex: &Dex) -> bool {
        self.selectable_moves(dex) == 0
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Side {
    pub team: Vec<Pokemon>,
    pub active: [Option<usize>; MAX_ACTIVE],
    #[serde(default)]
    pub conditions: Vec<SideConditionState>,
    #[serde(default)]
    pub switch_flag: [bool; MAX_ACTIVE],
    #[serde(default)]
    pub baton_pass: [bool; MAX_ACTIVE],
    #[serde(default = "can_terastallize")]
    pub can_terastallize: bool,
    #[serde(default)]
    pub switch_order: Vec<usize>,
}

fn can_terastallize() -> bool {
    true
}

impl Side {
    #[must_use]
    #[inline]
    pub fn active_at(&self, index: u8) -> Option<&Pokemon> {
        self.active
            .get(usize::from(index))
            .copied()
            .flatten()
            .map(|slot| &self.team[slot])
    }

    #[must_use]
    pub fn active(&self) -> &Pokemon {
        &self.team[self.active[0].unwrap_or(0)]
    }

    pub(crate) fn active_mut_at(&mut self, index: u8) -> &mut Pokemon {
        let slot = self.active[usize::from(index)].unwrap_or(0);
        &mut self.team[slot]
    }

    #[must_use]
    pub fn can_switch_to(&self, slot: usize) -> bool {
        !self.active.contains(&Some(slot))
            && self
                .team
                .get(slot)
                .is_some_and(|pokemon| !pokemon.is_fainted())
    }

    pub fn switches(&self) -> impl Iterator<Item = usize> {
        self.switches_at(0)
    }

    pub fn switches_at(&self, index: u8) -> impl Iterator<Item = usize> {
        let trapped = self
            .active_at(index)
            .is_some_and(|pokemon| !pokemon.is_fainted() && pokemon.locked_slot().is_some());
        (0..self.team.len()).filter(move |&slot| !trapped && self.can_switch_to(slot))
    }

    pub fn drag_candidates(&self) -> impl Iterator<Item = usize> {
        self.switch_order
            .iter()
            .skip(self.active.iter().flatten().count())
            .copied()
            .filter(|&slot| self.can_switch_to(slot))
    }

    #[must_use]
    pub fn is_defeated(&self) -> bool {
        self.team.iter().all(Pokemon::is_fainted)
    }

    #[must_use]
    #[inline]
    pub fn must_replace(&self, index: u8) -> bool {
        self.active_at(index).is_some_and(Pokemon::is_fainted)
            && self.switches_at(index).next().is_some()
    }

    #[must_use]
    pub fn condition(&self, id: SideConditionId) -> Option<&SideConditionState> {
        self.conditions.iter().find(|condition| condition.id == id)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherState {
    pub id: WeatherId,
    pub duration: u8,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Field {
    pub weather: Option<WeatherState>,
    #[serde(default)]
    pub terrain: Option<TerrainState>,
    #[serde(default)]
    pub pseudo_weathers: Vec<PseudoWeatherState>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PseudoWeatherState {
    pub id: PseudoWeatherId,
    pub duration: u8,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TerrainState {
    pub id: TerrainId,
    pub duration: u8,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Outcome {
    Win(SideId),
    Tie,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BattleState {
    pub turn: u32,
    pub prng: Prng,
    pub sides: Vec<Side>,
    pub field: Field,
    pub outcome: Option<Outcome>,
    #[serde(default)]
    pub last_move: Option<MoveId>,
    #[serde(default)]
    pub queue: Option<[Option<PausedAction>; MAX_POSITIONS]>,
    #[serde(default)]
    pub game_type: GameType,
}

impl BattleState {
    pub fn side_ids(&self) -> impl Iterator<Item = SideId> + use<> {
        SideId::ALL.into_iter().take(self.sides.len())
    }

    #[must_use]
    pub fn side(&self, side: SideId) -> &Side {
        &self.sides[side.index()]
    }

    #[must_use]
    #[doc = "# Panics\nPanics if the requested position does not refer to an active team member."]
    pub fn active(&self, position: impl Into<Position>) -> &Pokemon {
        let position = position.into();
        self.side(position.side)
            .active_at(position.index)
            .expect("the position exists in this battle")
    }

    #[inline]
    #[must_use]
    pub fn positions(&self) -> Positions {
        let mut positions = Positions::new();
        for (side, team) in SideId::ALL.into_iter().zip(&self.sides) {
            for (index, slot) in (0_u8..).zip(team.active) {
                if slot.is_some() {
                    positions.push(Position::new(side, index));
                }
            }
        }
        positions
    }

    #[must_use]
    pub fn must_switch(&self, position: impl Into<Position>) -> bool {
        let position = position.into();
        let side = self.side(position.side);
        if self
            .sides
            .iter()
            .any(|team| team.switch_flag.contains(&true))
        {
            side.switch_flag
                .get(usize::from(position.index))
                .copied()
                .unwrap_or(false)
        } else {
            side.must_replace(position.index)
        }
    }

    #[inline]
    #[must_use]
    pub fn awaiting_switch(&self) -> bool {
        for side in &self.sides {
            if side.switch_flag.contains(&true) {
                return true;
            }
            for (index, slot) in (0_u8..).zip(side.active) {
                if slot.is_some_and(|slot| side.team[slot].is_fainted())
                    && side.switches_at(index).next().is_some()
                {
                    return true;
                }
            }
        }
        false
    }
}
