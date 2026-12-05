/**
 * Common, easy-to-type English words for passphrases. Each word adds log2(length) bits of
 * entropy when chosen uniformly at random.
 */
export const passphraseWords: readonly string[] = `
  able about above absent absorb abstract absurd academy accent accept access accident
  account accuse achieve acid acorn acoustic acquire acre across act action active actor
  actual adapt add address adjust admit adobe adult advance advice aerobic affair afford
  afraid after again age agent agile agree ahead aim air airport aisle alarm album alert
  alien all alley allow almond almost alone alpha already also alter always amateur amazing
  amber among amount ample amused anchor ancient anger angle angry animal ankle announce
  annual another answer antenna anthem antique anxiety any apart apology appear apple
  approve apricot april arch arctic area arena argue arm armor army aroma around arrange
  arrest arrive arrow art artist ask aspect assist assume asthma athlete atlas atom attack
  attend attic auction audio august aunt author auto autumn avenue average avocado avoid
  awake aware away awesome awful awkward axis baby bachelor bacon badge bag bagel balance
  balcony ball ballet bamboo banana banjo banner bar barely bargain barley barrel base basic
  basil basket battle beach beacon bean beauty because become beef beetle before begin
  behave behind believe below belt bench benefit berry best betray better between beyond
  bicycle bid bike bind biology bird birth biscuit bitter black blade blame blanket blast
  bleak blender bless blind blood blossom blouse blue blur blush board boat body boil bone
  bonnet bonus book boost border boring borrow boss bottle bottom boulder bounce box boy
  bracket brain bramble brand brass brave bread breadth breeze brick bridge brief bright
  bring brisk broccoli broken bronze broom brother brown brush bubble buckle buddy budget
  buffalo bugle build bulb bulk bundle bunker burden burger burrow burst bus business busy
  butane butter buyer buzz cabbage cabin cable cactus cage cake call calm camel camera camp
  canal cancel candle candy cannon canoe canvas canyon capable capital captain car caramel
  carbon card cargo carpet carry cart case cash cashew castle casual cat catalog catch
  category cattle caught cause caution cave cedar ceiling celery cement census century
  cereal certain chair chalk champion change chaos chapel chapter charge chase chat cheap
  check cheese chef cherry chess chest chicken chief child chimney chisel choice choose
  chronic chuckle chunk churn cider cinnamon circle citizen city civil claim clap clarify
  claw clay clean clerk clever click client cliff climb clinic clip clock clog close cloth
  cloud clover clown club clump cluster clutch coach coast cobalt cocoa coconut code coffee
  coil coin collect color column combine come comet comfort comic common company compass
  concert condor conduct confirm congress connect consider control convince cook cookie cool
  copper copy coral core corn correct cosmos cost cottage cotton couch cougar country couple
  course cousin cover coyote crack cradle craft cram crane crash crater crawl crayon crazy
  cream credit creek crescent crew cricket crime crimson crisp critic crop cross crouch
  crowd crucial cruel cruise crumble crunch crush cry crystal cube culture cup cupboard
  curious current curtain curve cushion custom cute cycle cypress dad dahlia daisy damage
  damp dance dandelion danger daring dash daughter dawn day deal debate debris decade
  december decide decline decorate decrease deer defense define defy degree delay deliver
  delta demand denial denim dentist deny depart depend deposit depot depth deputy derive
  describe desert design desk despair destroy detail detect develop device devote dew
  diagram dial diamond diary dice diesel diet differ digital dignity dilemma dime dinner
  dinosaur direct dirt disagree discover disease dish dismiss disorder display distance
  divert divide dizzy dock doctor document dog doll dolphin domain dome donate donkey donor
  donut door dose double dove draft dragon dragonfly drama drastic draw dream dress drift
  drill drink drip drive drop drum dry duck duet dune during dusk dust dutch duty dwarf
  dynamic eager eagle early earn earth easel easily east easy echo ecology economy edge edit
  educate effort egg eight either elbow elder electric elegant element elephant elevator
  elite else embark ember embody embrace emerald emerge emotion employ empower empty enable
  enact end endless endorse enemy energy enforce engage engine enhance enjoy enlist enough
  enrich enroll ensure enter entire entry envelope episode equal equip era erase erode
  erosion error erupt escape essay essence estate eternal ethics evidence evoke evolve exact
  example excess exchange excite exclude excuse execute exercise exhaust exhibit exile exist
  exit exotic expand expect expire explain expose express extend extra eye eyebrow fable
  fabric face faculty fade faint faith falcon fall false fame family famous fan fancy
  fantasy farm fashion fatal father fatigue fault favorite feather feature february federal
  fee feed feel female fence fern festival fetch fever few fiber fiction fiddle field fig
  figure file film filter final find fine finger finish fire firm first fiscal fish fit
  fitness fix fjord flag flame flannel flash flat flavor flee flight flip float flock floor
  flower fluid flush flute fly foam focus fog foil fold follow food foot force forest forget
  fork fortune forum forward fossil foster found fox fragile frame frequent fresh friend
  fringe frog front frost frown frozen fruit fuel fun funny furnace fury future gadget gain
  galaxy gallery game gap garage garbage garden garlic garment gas gasp gate gather gauge
  gaze gecko general genius genre gentle genuine gesture geyser ghost giant gift giggle
  ginger giraffe girl give glacier glad glance glare glass glide glimpse globe gloom glory
  glove glow glue goat goblet goddess gold gondola good goose gopher gorilla gospel gossip
  govern gown grab grace grain granite grant grape grass gravel gravity great green grid
  grief grit grocery group grove grow grunt guard guess guide guilt guitar gull gym habit
  hair half hammer hammock hamster hand happy harbor hard harp harsh harvest hat have hawk
  hazard hazel head health heart heavy hedgehog height hello helmet help hen hero heron
  hickory hidden high hill hint hip hire history hobby hockey hold hole holiday hollow home
  honey honeybee hood hope horizon horn horror horse hospital host hotel hour hover hub huge
  human humble humor hundred hungry hunt hurdle hurry hurt husband husky hybrid ice icon
  idea identify idle igloo ignore ill illegal illness image imitate immense immune impact
  impose improve impulse inch include income increase index indicate indigo indoor industry
  infant inflict inform inhale inherit initial inject injury inner innocent input inquiry
  insect inside inspire install intact interest into invest invite involve iris iron island
  isolate issue item ivory ivy jacket jaguar jar jasmine jazz jealous jeans jelly jewel
  jigsaw job join joke journey joy judge juice jump jungle junior juniper junk just kangaroo
  kayak keen keep ketchup kettle key kick kid kidney kind kingdom kit kitchen kite kitten
  kiwi knee knife knock know koala lab label labor ladder lady lagoon lake lamp language
  lantern laptop larch large lark later latin lattice laugh laundry lava lavender law lawn
  lawsuit layer lazy leader leaf learn leave lecture ledger left leg legal legend leisure
  lemon lend length lens leopard lesson letter level liberty library license life lift light
  like lilac limb limit linen link lion liquid list little live lizard llama load loan
  lobster local lock locket logic lonely long loop lottery lotus loud lounge love loyal
  lucky luggage lumber lunar lunch luxury lynx lyrics machine mad magic magnet magpie
  mahogany maid mail main major make mallet mammal man manage mandate mango mansion mantle
  manual maple marble march margin marigold marine market marriage marsh mask mass master
  match material math matrix matter maximum maze meadow mean measure meat mechanic medal
  media melody melt member memory mention menu mercy merge merit merry mesh message metal
  meteor method middle midnight milk million mimic mind minimum minor mint minute miracle
  mirror misery miss mistake mitten mix mixed mixture mobile mocha model modify molar mom
  moment monitor monkey monster month moon moose moral more morning mosaic mosquito moss
  motel mother motion motor mountain mouse move movie much muffin muffler mule multiply
  muscle museum mushroom music must mutual myself mystery myth naive name napkin narrow
  nation nature near neck nectar need negative neglect neither nephew nerve nest net network
  neutral never news next nice nickel night nimbus noble noise nominee noodle normal north
  nose notable note nothing notice novel now nuclear number nurse nut nutmeg oak oasis
  oatmeal obey object oblige obscure observe obtain obvious occur ocean october octopus odor
  off offer office often oil okay old olive olympic omit once one onion online only opal
  open opera opinion oppose option orange orbit orchard orchid order ordinary organ orient
  original ostrich other otter outdoor outer output outside oval oven over own owner oxygen
  oyster ozone pact paddle paddock page pagoda pair palace palm panda panel panic panther
  paper parade parent park parrot parsley party pass pastel patch path patient patrol
  pattern pause pave payment peace peach peanut pear peasant pebble pecan pelican pen
  penalty pencil people pepper perfect permit person pet petal pewter phone photo phrase
  physical piano pickle picnic picture piece pig pigeon pill pilot pinecone pink pioneer
  pipe pitch pixel pizza place planet plastic plate play please pledge pluck plug plum
  plunge poem poet point polar pole police polka pond pony pool poppy popular porch portion
  position possible post potato pottery poverty powder power practice prairie praise predict
  prefer prepare present pretty pretzel prevent price pride primary print priority private
  prize problem process produce profit program project promote proof property prosper
  protect proud provide public pudding puffin pull pulp pulse pumpkin punch pupil puppy
  purchase purity purpose purse push put puzzle pyramid quality quantum quarter quartz
  question quick quill quilt quit quiz quote rabbit raccoon race rack radar radio radish
  rail rain raise raisin rally ramp ranch random range rapid rare rate rather rattle raven
  raw razor ready real reason rebel rebuild recall receive recipe record recycle reduce reef
  reflect reform refuse region regret regular reject relax release relief rely remain
  remember remind remove render renew rent reopen repair repeat replace report require
  rescue resemble resist resource response result retire retreat return reunion reveal
  review reward rhubarb rhythm rib ribbon rice rich ride ridge right rigid ring ripple risk
  ritual rival river road roast robin robot robust rocket romance roof rookie room rose
  rosemary rotate rough round route royal rubber ruby rude rug rule run runway rural sad
  saddle sadness safe saffron sage sail salad salmon salon salt salute same sample sand
  sapphire satin satisfy sauce sausage save say scale scan scare scarf scatter scene scheme
  school science scissors scone scorpion scout scrap screen script scrub sea seagull search
  season seat second secret section security seed seek segment select sell seminar senior
  sense sentence sequoia series service session settle setup seven shadow shaft shallow
  share shed shell sherbet sheriff shield shift shine ship shiver shock shoe shoot shop
  short shoulder shove shrimp shrug shuffle shy sibling sick side siege sight sign silent
  silk silly silver similar simple since sing siren sister situate six size skate sketch ski
  skill skin skirt skull slab slam sleep slender slice slide slight slim slogan slot sloth
  slow slush small smart smile smoke smooth snack snail snake snap sniff snow soap soccer
  social sock soda soft solar soldier solid solution solve someone song sonnet soon sorry
  sort soul sound soup source south space spare sparrow spatial spawn speak special speed
  spell spend sphere spice spider spike spin spinach spirit split spoil sponsor spoon sport
  spot spray spread spring sprout spruce spy square squeeze squirrel stable stadium staff
  stage stairs stamp stand start state stay steak steel stem step stereo stick still sting
  stock stomach stone stool stork story stove strategy street strike strong strudel struggle
  student stuff stumble style subject submit subway success such sudden suffer sugar suggest
  suit summer summit sun sunny sunset super supply supreme sure surface surge surprise
  surround survey suspect sustain swallow swamp swan swap swarm swear sweet swift swim swing
  switch sword symbol symptom syrup system table tablet tackle tag tail talent talk
  tangerine tank tape target task taste tattoo taxi teach team teapot tell ten tenant tennis
  tent term test text thank that theme then theory there they thimble thing this thistle
  thought three thrive throw thumb thunder thyme ticket tide tiger tilt timber time tiny tip
  tired tissue title toast today toddler toe together toilet token tomato tomorrow tone
  tongue tonight tool tooth top topaz topic topple torch tornado tortoise toss total toucan
  tourist toward tower town toy track trade traffic tragic train transfer trap trash travel
  tray treat tree trellis trend trial tribe trick trigger trim trip trophy trouble truck
  true truly trumpet trust truth try tube tuition tulip tumble tuna tundra tunnel turkey
  turn turnip turtle tweed twelve twenty twice twin twist two type typical umbrella unable
  unaware uncle uncover under undo unfair unfold unhappy uniform unique unit universe
  unknown unlock until unusual unveil update upgrade uphold upon upper upset urban urge
  usage use used useful useless usual utility vacant vacuum vague valid valley valve van
  vanilla vanish vapor various vast vault vehicle velcro velvet vendor venture venue verb
  verify version very vessel veteran viable vibrant victory video view village vintage
  violet violin virtual virus visa visit visual vital vivid vocal voice void volcano volume
  vote voyage waffle wage wagon wait walk wall walnut walrus want warm warrior wash wasp
  waste water wave way wealth wear weasel weather web wedding weekend weird welcome west wet
  whale what wheat wheel when where whip whisper wide width wife wild will willow win window
  wine wing wink winner winter wire wisdom wise wish witness wolf woman wombat wonder wood
  wool word work world worry worth wrap wreck wrestle wrist write wrong yacht yard year
  yellow yogurt you young youth zebra zephyr zero zigzag zinc zipper zone zoo
`
  .trim()
  .split(/\s+/);
