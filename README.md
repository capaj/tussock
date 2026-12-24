<img src="assets/icon.svg" width="64" height="64" alt="">

# minecraft-realistic

Created in [T3 Code](https://t3.codes).

**Tussock** is an original voxel survival sandbox for the browser. You dig, build, craft, farm, fight and get through the night in a world of metre-sized blocks, lit and textured like a real place. The loop is the one the genre is known for. The world, creatures, textures, interface, sounds and music are its own.

![A river valley between blossom woods and red terraces](docs/valley.jpg)

| | |
|---|---|
| ![Blossom trees](docs/blossom.jpg) | ![A meadow terrace, every blade of grass on its own](docs/meadow.jpg) |
| ![A shagbrow, a lopkin and drumlins](docs/herd.jpg) | ![Drumlin fleece](docs/fleece.jpg) |
| ![Lake and clouds](docs/lake.jpg) | ![Dusk over the water](docs/dusk.jpg) |
| ![Under water](docs/underwater.jpg) | ![Magma in a cave](docs/cave.jpg) |
| ![A cottage at night](docs/cottage.jpg) | ![Digging](docs/digging.jpg) |
| ![A mine cart above the lake](docs/railway.jpg) | ![Rowing](docs/boat.jpg) |
| ![A gallop over red sand](docs/riding.jpg) | ![A tame wolf, a horse and a pig on ropes](docs/ropes.jpg) |
| ![A robin on a fence](docs/robin.jpg) | ![A bumblebee, a swallowtail and a brimstone](docs/butterflies.jpg) |
| ![Honeybees at two hives](docs/bees.jpg) | ![Hens, a cock and chicks](docs/hens.jpg) |
| ![Friends around a campfire](docs/together.jpg) | ![In front of a mirror with a torch in the hand](docs/mirror.jpg) |
| ![A dragon on its ledge in the High Fells](docs/dragon.jpg) | ![Settlers in front of their house](docs/settlers.jpg) |
| ![A village in the meadows](docs/village.jpg) | ![The same village at night](docs/village-night.jpg) |

All pictures are taken in the game at the Ultra setting.

## Running it

```sh
npm install
npm run dev      # http://localhost:5173
```

`npm run build` writes a static site to `dist/`, `npm run preview` serves it, and `npm test` runs the tests. `npm run typecheck` checks the types with `bun check`, and so does `npm run build` before it builds: these two need [Bun](https://bun.sh) 1.5 or newer. You need a browser with WebGL 2 and, for good frame rates, a graphics card. On computers with two graphics chips the browser may pick the slower one: F3 shows which one is in use.

## Playing

| Key | |
|---|---|
| W A S D | walk |
| Space | jump, swim up, climb; twice to fly in creative mode; on a horse: hold and let go to leap |
| Shift | sneak, never step off an edge; get out of a boat or cart, get off an animal |
| W twice, Ctrl or R | sprint |
| Left mouse | dig, attack |
| Right mouse | place, use, eat, get in or on, tie a rope, draw the bow, hold up the shield |
| Middle mouse | pick the block in view |
| 1 to 9, wheel | choose what to hold |
| F | swap your hands; in the satchel: put what is under the pointer into the left one |
| E | satchel and crafting |
| Q | drop one, with Ctrl all |
| F1, F2, F3, F5 | hide the interface, save a picture, show numbers, see yourself |
| T | talk (when playing together) |
| Tab | see who is here, with distance and ping, and go to somebody (when playing together) |
| Esc | pause |

- **World:** endless and made from a seed. 13 regions from reed marsh to snowfield, rivers, caves with magma, ores and crystals, villages, and lonely homesteads.
- **Things:** 179 blocks, 412 items (every kind of potion counted), 238 recipes. Tools come in wood, stone, copper, iron and diamond, armour from copper upwards. There are also a bow and a shield, a fishing rod and a clock, buckets, crates and barrels, signs to write on, bedrolls, flower pots, cake and wheat to farm. A kiln smelts anything, a forge does ore and a smokehouse food twice as fast, a campfire needs no fuel, and a compost bin turns leftovers into bone meal. A bale of hay softens a fall, a cauldron full of water helps whoever is on fire, and a chimney pot smokes on top of the roof. Doors, hatches, fences and gates come in every wood, walls in several stones.
- **On the move:** boats from four kinds of wood for two people, and carts on rails that bend, climb and switch. Drive rails push when they get a signal, sensor rails give one. A trigger rail with a signal throws riders out. Boats also come with a crate, carts with a crate, a kiln as an engine, a hopper or a blast keg.
- **Finding your way:** the bar above the slots is a compass. A little house on it stands for the place where you wake up. Below ground the number beside it is your height.
- **Creatures:** ninety kinds, from the frog to the dragon, see below. None of them ever breaks, takes or places a block.
- **Animals:** can be fed, bred and led on ropes. Many can be won over, and many ridden, across the land, through the sea, over magma and through the air. Wild birds, bumblebees and butterflies come and go on their own.
- **Mining:** iron lies nearly everywhere below ground and takes a stone pick. Diamonds glow faintly and take an iron pick. The first ones lie at a height of 36, most of them at 20 and below, where the number beside the compass turns blue. Up to a height of 10 the caves are full of magma. Long tunnels show more than deep holes. A full set of armour takes 24 ingots or diamonds.
- **After dark:** skeletons, zombies, spiders and others come out where neither the sky nor a lamp gives light, in caves at any time. Wolves hunt in packs, and craglings throw stones. When the sun rises, zombies and skeletons under the open sky catch fire. Everybody else lives on by day. Wolves just leave people alone then, and at night a bone in the hand holds them off. Puffcaps, the red mushrooms on four feet, mean no harm: one that notices you follows you around for about ten seconds out of curiosity, then it goes somewhere else.
- **Modes:** survival, creative, and a peaceful option. A day lasts 20 minutes. Worlds are saved in the browser.

Not included: other dimensions (their creatures live in fitting places here), weather, maps, banners, crossbows for players, horse armour, and on purpose anything alive that blows holes into what you have built.

### Your look

![Twelve people to start from, and the chosen one in front of a lake](docs/looks.jpg)

*Your look* on the title screen, or a click on the person standing there, lets you choose before you play. Start from one of twelve people, six women and six men, or let *Surprise me* decide, and change what you like: skin, eyes, eleven kinds of hair in thirteen colours, beards, seven kinds of clothes from dungarees to a dress or a long coat in sixteen colours, hats, scarf, cloak, glasses, freckles and so on. Drag to turn around. Armour goes on top.

In the game a **mirror** does the same. It is made at the workbench from six planks, two sheets of glass and a bar of copper, stands two blocks tall, and opens the choice with a right click or a tap. It also really reflects: you, your torch, the clouds, and whatever comes up from behind.

Everybody you play with sees your look, and a change at once. The server keeps it with your belongings. What you chose last counts, on whichever computer that was. People who never chose get one of the twelve, in a colour nobody else is wearing as long as there is one left.

### Both hands

![Digging for iron with a torch in the left hand](docs/torch.jpg)

The slot to the left of the others is your left hand. A torch in it lights the way while the right hand digs, and others see that light too. F swaps what the two hands hold, on a phone a tap on the slot does.

The left hand also acts, whenever the right one has nothing to do with a click of the right mouse button: it puts up the torch while you hold a pick, holds up a shield next to a blade, or eats. Arrows in it are shot first.

### Villages

![A village in the meadows, late in the afternoon](docs/village.jpg)

Eight to seventeen people live in each of them, children included, together with cats, farm animals and an iron golem. On land the next one is usually less than 500 blocks away, and a new world starts between 100 and 600 blocks from one. Whoever arrives reads what it is called and how many people live there.

| | |
|---|---|
| ![People meet at the well](docs/square.jpg) | ![A village in the dunes, with market stalls and an iron golem](docs/village-dunes.jpg) |

- **What stands there:** in the middle a square with a bell, benches and a well, a fountain or a pillar of lamps. Streets with lamps lead from there to the houses and market stalls, to a smithy and other places of work, to fields, pens, a stable, gardens, beehives and stacks of hay. Workshops belong to scribes, mapmakers, masons, weavers, butchers, tanners, hunters and healers, by the water also to a fisher. No village has all of them, and no two are alike.
- **How they build:** as the land suggests. Plaster, brick, tiles and thatch in the meadows, boards and slate among the pines and in the snow, birch and blossom wood where these trees grow, sandstone and flat roofs in the dunes and canyons.
- **Trading:** a right click on somebody shows what they buy and sell, see [below](#creatures). Butchers, tanners and mapmakers live only in villages. A mapmaker also tells you where the next village lies, and sells a bell to those who trade with them often.
- **Their day:** everybody has a bed and a place to work. They set out in the morning, meet at the bell in the afternoon and go home at dusk. The golem goes its rounds through the streets. Two people who were each given bread have a child, as long as there is room for one more.
- **The bell:** ring it with a right click, and everybody nearby runs inside and stays there for twenty seconds. If robbers are close, it also tells you how many and in which direction. A signal rings it as well.
- **Crates and barrels:** nobody minds if you look into them. What they hold depends on the house: iron at the smithy, books and now and then a rune at the library, arrows at the hunter's, food nearly everywhere.
- **Abandoned villages:** one in about thirty. It is dark there, the walls have holes, and nobody is left but cats and the moonstruck.
- **Worlds that exist already** get villages too, but only where nobody has been yet. Everywhere else the land and all that people have built stay as they are.

### Creatures

![A dragon on its ledge in the High Fells](docs/dragon.jpg)

Ninety kinds live here, with a counterpart to every creature of the game that made this genre famous. Only the one that creeps up and explodes is missing, on purpose. **None of them breaks, takes or places a block**, and neither does anything they throw, spit or breathe. A test lets every kind loose among one of every block to make sure. Two old habits remain: drumlins and shagbrows graze, and crops grow faster where bees pass by.

| | |
|---|---|
| ![Settlers in front of their house, with their cat and an iron golem](docs/settlers.jpg) | ![A spider leaps, zombies and a lankin behind it, seen by torch light](docs/night.jpg) |
| ![Ember herons on magma, a kindler and two brocks](docs/depths.jpg) | ![Reef fish, a pufferfish, a turtle, a nautilus and dolphins](docs/sea.jpg) |
| ![Pandas with their reed](docs/pandas.jpg) | ![Goats and llamas high up](docs/goats.jpg) |
| ![A pedlar with two pack llamas](docs/pedlar.jpg) | ![The barrow king rises next to a campfire](docs/king.jpg) |

**An open door lets everybody in, a closed one holds them out**, friend and enemy alike, and gates do the same. Stout ones like horses and spiders draw in their sides on the way through. Only what is taller than the doorway stays outside, like an iron golem or a camel. Settlers and pedlars are the only ones who open doors themselves, and they close them again. An animal of your own comes in after you, and waits outside while the door is closed.
| ![Sporebrows and frogs in the marsh](docs/marsh.jpg) | ![A camel with its calf](docs/camels.jpg) |

**By day, on land**

| | |
|---|---|
| Cat, ocelot | Every village has two or more cats, most homesteads have one, and some stray through the marsh. Each raw fish has a chance of one in three to win it over. A right click strokes it, and it purrs; one that is not yours lets you if you sneak up on it. While you sneak, a click makes your own cat follow or sit. It brings you something in the morning, and nightkites do not dare to dive near it. Ocelots in the broadleaf woods only lose their fear |
| Parrot | Broadleaf and blossom woods. Seeds win it over. It sits on your shoulder, dances to music and repeats what it hears |
| Donkey, mule, llama | They carry crates, donkeys and mules up to 15 slots. A mule has a horse and a donkey for parents. Llamas from the High Fells and the canyons walk behind each other in single file, and spit |
| Camel | Dunes. Needs only a saddle. Hold Space and let go: a bound of a dozen blocks |
| Sporebrow | Marsh. A shagbrow with mushrooms on its back. A bowl gets stew from it, and shears turn it into an ordinary shagbrow |
| Mossback | Maple and pine woods. Digs up seeds, flowers and now and then a penny, and leaves the ground as it was |
| Armadillo | Dunes and canyons. Curls up when it smells danger. Six of its plates make armour for a wolf |
| Others | Pandas among the blossoms, polar bears in the snow (keep away from their cubs), goats that charge at whoever stands still for too long, frogs, turtles, and bats in the caves |

**In the water**

| | |
|---|---|
| Fish | Trout, char, reef fish in many colours, and pufferfish that swell up when somebody comes too close. A bucket of water takes one along |
| Dolphins | You swim faster next to them. Give one a fish and it leads you to a village or a homestead |
| Nautilus | Each pufferfish has a chance of one in three to win it over. With a saddle it carries you into the depths, and you need not hold your breath |
| Axolotl | Ponds in the marsh. Hunts what lives in the water, and heals you a little if you helped |
| Squids | Give ink, and those that glow give glowing ink |
| Anglerfish | Deep places of the sea. Their stare hurts after a moment. A great angler rules over some of them |

**At night and in caves**

![Early in the morning two zombies and a skeleton are on fire. The bandit, the spider, the witch and the cragling do not mind the sun](docs/sunrise.jpg)

**The sun sets fire to zombies and skeletons under the open sky**, from the moment it rises until it sets, and they burn until nothing is left of them. A roof, the leaves of a tree and water protect them. Mummies, the sand-coloured skeletons from the dunes and the black ones from the magma are used to worse and do not burn. The fire never spreads to blocks or to anybody else, but keep your distance while they burn: a blow from such a zombie or an arrow from such a skeleton can set you on fire.

**All the others stay alive in the sun**, so look around before you leave the house in the morning. Spiders and craglings start no fight in daylight and soon let go of whoever they were after, a gnarl stands still until it is dark again, and nightkites and dirges fly off when the sun comes up.

| | |
|---|---|
| Skeletons | Shoot from a distance and run from wolves, which cannot leave a bone alone. In the snow their arrows slow you down, in the marsh they poison. By the magma there are tall black ones with blades, and now and then one leaves its skull behind |
| Zombies | The drowned come out of the water, those from the snow throw ice, and mummies wait in the dunes and make you hungry. Settlers whom they bite are moonstruck, until a flask of weakness and an aurora apple or the light of the sun gives them their own mind back |
| Spiders | Leap at you and climb walls. In bright daylight they leave you alone. Small venomous ones live in the caves, and fit through a hole of one block |
| Slimes | Fall apart into smaller ones. The brimstone jelly is harmless: give it a block and knock it about like a ball |
| Witch | Throws flasks, and drinks one herself when she needs it |
| Nightkites | Come for those who have not slept for three nights |
| Lankin | Tall, thin and peaceful, as long as you do not look it in the face |
| Gnarl | Birch woods. Moves only at night and while nobody is looking, and nothing hurts it. Fell the tree it belongs to |
| Dust devil | Dunes and canyons. Leaps about in long arcs, throws gusts of wind and sends arrows back |
| Delver | Sleeps under some places far below. It is blind, hears every step and is stronger than you. You get three warnings. Once it has been quiet for a minute, it leaves |

**Deep down, by the magma**

| | |
|---|---|
| Brocks | Leave you alone if you wear something made of copper, and swap things for copper ingots. Their guards make no exceptions |
| Ember heron | Walks on magma. With a saddle it takes you along |
| Kindler, razorback, cave limpet | The first throws embers, the second tosses you into the air, and what the third shoots makes you float |
| Dirge, lilt | A dirge drifts over dunes and canyons at night, but never over places where people have built. Its balls of fire can be struck back. Its tears and moss make a dry lilt. Put into water, that grows into a good-humoured cousin, which likes snowballs and carries you through the air in a harness. Friends can stand on its back and come along |

**People, golems and robbers**

![The goods of a scribe](docs/trade.jpg)

| | |
|---|---|
| Settlers | Live in the villages, and two or three grown-ups in every homestead, some of them with a child. They work by day and sleep at night, and close every door they open. Right click shows what they buy and sell for silver pennies. Farmer, fisher, smith, scribe, weaver, mason, healer and hunter, and in the villages also butcher, tanner and mapmaker, each have their own goods, new ones twice a day, and the more you trade with one, the more they offer. Whoever attacks them only knocks them down for a while |
| Pedlar | Comes by on some mornings with two llamas and things that are hard to find, in a village to the square, and stays for forty minutes |
| Iron golem | Four blocks of iron in the shape of a T, and a lantern on top. Protects villages and homesteads and everybody in them |
| Snowman | Two blocks of packed snow and a flower pot. Throws snowballs at whatever comes at night |
| Copper porter | A block of copper and a flower pot. Carries things out of barrels into the crates where they belong |
| Pixie | Meadows, birch and blossom woods. Give it something, and it brings you more of the same |
| Bands | From the sixth day on, bandits with crossbows and marauders with axes roam the land. If you beat their captain, the others follow you to the next homestead or village in three waves, with a warlock and later on a war ox. Help the settlers, and they ask for less for a day and give you presents |

**Two giants**

| | |
|---|---|
| Dragon | Circles over the highest summits of the High Fells and warns you once. Now and then it lands to rest, and there it can be reached. It leaves a heart and a lot of experience, and after 20 days another one moves in |
| Barrow king | Hang three soot skulls over a campfire in the open. He spits skulls from three mouths. His crown makes whoever wears it swift, strong and fireproof |

In peaceful worlds everything that hunts people stays away, and the dragons leave everybody alone. In creative mode there is an egg for every kind. Worlds that exist already get the newcomers where somebody comes by again, but no settlers in a house in which somebody has built or broken something.

### Companions, mounts and ropes

| | |
|---|---|
| Wolf | Lives in packs in the woods (broadleaf, birch, maple, pine) and in the snow. By day it leaves people alone unless somebody strikes it, which brings the pack down on them. At night it hunts them, and more packs come by, which move on in the morning. Click on one with bones: it eats every one of them, and each has a chance of one in three to make it your ally, even in the middle of an attack. An ally sits down first. A right click strokes it for as long as you hold the button: it closes its eyes and wags its tail. While you sneak, the same click makes it follow or sit. It catches up when you get too far ahead and goes for whatever you fight. Meat heals it, and two well-fed ones have pups. Flowers, ferns and coal recolour its collar, and six armadillo plates make armour for it |
| Bones | Left behind by skeletons, wolves, shagbrows and pigs, found in the crates of homesteads and on the hook of a fishing rod |
| Horse | Lives in open country. Click on it with apples: each one makes it trust you more, and after seven at the most, usually two or three, it is yours. Aurora apples work faster, wheat more slowly. Or climb on with an empty hand and let it throw you off until it stops doing so. Under a saddle it goes where you look, at a walk, trot, canter or gallop, and at most 7 to 13 m/s depending on the animal. It wades through shallow water and swims through deep. Hold Space and let go to leap, 1 to 5 blocks high. Its hearts take the place of the food bar while you ride |
| Pig | Needs no taming, only a saddle. A good deal slower than a horse |
| Saddle | Two bars of iron and three hides at the workbench, or found in homesteads, smithies and stables. Shears take it off again. It also fits donkeys, mules, camels, ember herons and nautiluses |
| Rope | Twine and resin make two. Right click leads an animal or tows a boat, a second click on a fence ties it there. Fences can be tied to each other as well. A rope pulls from 5.5 m and snaps at 11 m |

In worlds that were explored before these animals existed, they move in when somebody comes by again.

### Birds, bees and butterflies

![Ducks and their ducklings](docs/ducks.jpg)

| | |
|---|---|
| Wild birds | Robins, blue tits, chaffinches, sparrows, blackbirds, song thrushes, crossbills, snow buntings, woodpeckers, kingfishers, swallows, crows, magpies, gulls, herons, hawks, vultures, wild geese, tawny and snowy owls, and ducks with ducklings. Each kind lives in the regions that suit it and has its own song or call. They fly up when somebody comes close. Sneaking gets you much closer, and seeds dropped on the ground bring the small ones to you. An arrow can bring one down, for feathers and sometimes meat |
| Insects | Bumblebees, seven kinds of butterflies and dragonflies by day, moths around lamps at night. They sit on the actual blossoms, so more flowers bring more of them |
| Honeybees | Up to three live in a nest that hangs on a tree, mostly in meadows, or in a hive you build from planks and three honeycombs. They bring pollen home, and crops they pass on the way grow faster. Once honey drips from the entrance, shears cut three honeycombs and a vial fills with honey, which ends venom. That makes them angry unless a campfire burns below. A bee stings once and dies of it. Two that were given flowers have a young one |
| Hens | Follow seeds, breed, lay eggs, flutter down from any height and drop feathers and meat. Cocks crow in the morning. An egg can be roasted, baked into a cake or thrown: a chick hatches from one in eight. Keep them behind a fence, because cindertails hunt them |

Older worlds get hens and nests as well, in land that is visited again.

### Runes and potions

![A rune table between bookshelves, an alembic and an anvil](docs/runes.jpg)

Digging ore, smelting, breeding, fishing and fighting give experience. It is spent on runes, which make tools, weapons and armour better. There are 23 of them, from digging faster to walking through water with ease.

| | |
|---|---|
| Rune table | Offers three runes for a thing or a book, paid with levels and crystal shards. Up to 15 bookshelves around it make them stronger |
| Anvil | Mends things with what they are made of, joins two of a kind, lays the runes of a book on them, gives names. It wears out |
| Whetstone | Joins two worn things for free, or grinds runes off and gives some of their experience back |
| Alembic | Brews three vials at a time over coal. It names what each ingredient does |

Potions heal, harm, speed up, slow down, let you see in the dark or breathe under water, and so on. A crystal shard makes them stronger, thrum dust makes them last longer, and spore dust turns them into flasks to throw. Milk ends every effect.

### Circuits

![Signal lines, a repeater, a piston and lamps](docs/thrum.jpg)

*Thrum* is a violet mineral found deep down, mined with an iron pick or better. Its dust, laid on the ground, carries a signal for 15 blocks.

| | |
|---|---|
| Give a signal | lever, buttons, plates and scales, thrum torch, thrum block, sensor rail, watcher (sees a block change), daylight plate |
| Change it | torch (turns it around), repeater (refreshes, delays, holds), comparator (compares, subtracts, reads how full a crate is) |
| Obey it | lamp, piston and sticky piston, doors, hatches and gates, dispenser, dropper, hopper, chime, bell, blast keg, drive rail, trigger rail |

Pistons move up to twelve blocks, resin blocks take their neighbours along. The recipe book in the workbench shows how everything is made and marks what the satchel has the materials for. Its search also understands the names these things have in other games.

## On a phone or tablet

Start the server (see below) and open the address it shows in the browser of the phone. The game notices fingers by itself; a mouse or a finger can take over at any time.

| Touch | Does |
| --- | --- |
| Stick on the left | Walk |
| Drag anywhere | Look around |
| Tap the world | Build, use, open, get in, strike what is under the finger |
| Keep a finger on it | Dig. With a bow in hand: draw it. With a shield: hold it up. With food: eat, or feed the animal under the finger |
| Upper arrow | Jump, swim up. Twice: fly (creative). On a horse: hold and let go to leap |
| Lower arrow | Sneak until the next touch. In the air and in water: down. In a boat or cart, on an animal: get off |
| Double arrow | Sprint |
| Slots | Choose. Keep a finger on one to drop it |
| The slot to their left | Your left hand. Tap it to swap hands |
| Three dots | Satchel and crafting |
| Top | Change the view, see who is here and go there, talk (both with others), pause |

In the satchel a tap takes and puts, dragging moves, tapping twice sends across, and a resting finger takes half or puts one by one. Single blocks are climbed without a jump; the settings can turn that off.

Android goes full screen with the first touch. iPhones only allow that from the home screen: Share, then "Add to Home Screen".

## Playing together

Up to 32 people in one world, over the local network:

```sh
npm run server                                # builds the game and starts a server
npm run server -- --name "Heron Fell"         # with options; --help lists them all
```

The server prints its addresses. The others open one of them, such as `http://192.168.1.20:4270`, in a browser and have nothing to install. Servers in the same network also appear by themselves on the title screen and under *Play together*, whether the game comes from a server or from `npm run dev`. `npm run binary` packs server and game into one program, `release/tussock-server`, that needs neither Node nor these files (building it needs [Bun](https://bun.sh)).

| | |
|---|---|
| ![Friends around a campfire](docs/together.jpg) | ![The list of players, and everybody on the compass above the slots](docs/compass.jpg) |

- **Finding each other:** on the compass above the slots, everybody within 60° to either side has a dot in the colour they wear on top, smaller the further off they are. If two wear the same one, the second dot has a hole in it. An arrow at the edge stands for those further round, a small one above or below a dot for those much higher or lower. Sneaking hides you.
- **Going there:** Tab (or the button with two heads) lists everybody with direction, distance and ping, the time their line takes there and back. Choose somebody and you stand in front of them a moment later. Boats and animals stay behind, ropes come back into the satchel. A tap leaves the list open, holding the key shows it for as long, and the feet can walk on meanwhile.
- **Options:** `--mode creative`, `--seed`, `--peaceful`, `--no-pvp`, `--password`, `--max`, `--port`, `--world` (a file), `--hidden`. While it runs, it takes `list`, `say`, `kick`, `save` and `stop`.
- **World:** kept in the folder `worlds`, saved every 30 seconds, whenever somebody leaves, and at the end. The save before is kept as `.old` and steps in if the file is damaged.
- **Dropping out:** belongings and place are kept under the player's name and reach the server within a quarter of a second. If a computer dies, its player comes back under the same name, from any computer, to the same spot with the same things. If only the connection fails, the page waits and goes back in by itself.
- **Restarting and updating:** the server may be stopped, updated or crash while people are playing. Their pages wait, and as soon as it runs again at the same address they load the version it has by then and go back in, everybody with their own place and things. Nothing hurts them before they touch a key, the mouse or the screen. Loading the page again leads back in too, only *Leave* ends it. A page older than the server, wherever it came from, fetches the right one first.
- **Night** passes when at least half of the players are in bed. The world rests while nobody is there.
- **Trust:** each player's computer moves its own player and looks after health and belongings, and a name is all it takes to be somebody. That suits friends in one house, not the open internet. Connections are not encrypted.
- **Firewall:** the server's computer has to let in TCP port 4270, and UDP port 4271 for the list of servers.

With 32 simulated players everybody got the full 20 reports a second, at 45 to 70 KB/s each (`node tools/crowd.ts`).

## Speed

Measured with `tools/bench.mjs` in sixteen demanding places (meadow, forest, lake at dusk, a herd close up, settlers at home, a village by day and at night, the creatures of the night, a shoal of fish, the dragon, fast flight and so on):

| Graphics chip | Screen | Setting | Frames per second |
|---|---|---|---|
| Radeon RX 9070 XT | 1920×1080 | High, limiter off | 280 to 567 |
| | 3840×2160 | High | 60 (screen limit) |
| | 6144×3456 | High | 55 to 60 |
| | 6144×3456 | Ultra | 50 to 57 |
| Radeon graphics inside a Ryzen 9 9900X (two compute units) | 1920×1080 | Auto, settles on Low or Lowest | 43 to 60 |

These are averages. In the 6K and integrated chip rows single frames can take 33 ms, a dip to 30. Above a certain size the scene is drawn smaller and scaled up over several frames, so 4K at High is drawn at 2565×1443.

The Auto setting starts from what the graphics chip can do. When the frame rate falls below 47 for more than a moment it lowers the internal resolution first and the quality tier second. The quality can also be fixed in the settings.

## How it works

TypeScript and [three.js](https://threejs.org) with a renderer of its own on top (`src/render`):

- **Grass, leaves and plants** are generated on the graphics card, blade by blade. They sway in gusts that travel over the land and part around creatures.
- **Blocks** use 55 materials with colour, normals, height and roughness. Near surfaces have real depth (parallax).
- **Light** comes from a physical sky, shadow maps in four cascades, bounced light baked per voxel in workers, ambient occlusion, light shafts and torch light that floods through the world. The blue of crystals is kept apart from it and colours whoever stands next to them.
- **Water** has waves, refraction, reflections, depth colour and caustics.
- **Clouds** are real volumes: blocky puffs with soft edges that drift with the wind, let the sun through and cast shadows on the land.
- **Mirrors:** the world is drawn a second time from behind the glass, only what can be seen through its frame, with the same grass, fur, water and light (`src/render/mirrors.ts`). On a Radeon RX 9070 XT that takes 0.6 to 0.8 ms. Two at a time are live at High and Ultra, one below that, and from far away they show plain silver.
- **People** are put together from boxes like everything that lives here (`src/entity/clothes.ts`). Hair, beards, straw and fleece are the same strands as the animals' coats, and skirts and coats give way to the legs. A look is twelve small numbers, so it travels in one short message.
- **Birds and insects** have wings drawn feather by feather, or with the markings of real butterflies. The server only announces what one is about to do, and every computer works out the same flight from that, so dozens of them cost next to no traffic.
- **Horses** choose their gait by their speed. A hoof stays on the spot where it came down until it is lifted again, and shoulder, knee and fetlock bend as that requires. Its sound and the dust come at the moment it lands (`src/entity/gait.ts`).
- **Sharp in motion:** every picture is refined with the ones before it. Each limb, tool and loose block has a number in a buffer of its own that tells where it was one picture ago, so moving legs and coats stay as clear as the land around them (`src/render/movers.ts`).
- **Distance:** simplified terrain continues beyond the detailed chunks, up to 2.2 km on Ultra, with the houses of the villages on it.
- **Villages** follow from the seed like everything else in the land: a square, streets that go along with the ground, and each house in the best free place beside them (`src/world/gen/villages.ts`, `houses.ts`). Every computer works out the same ones, down to the last flower pot, so nothing about them has to be sent.
- **Sound and music** are calculated when the game starts. There are no recordings.

The game itself runs at a fixed 20 steps per second (`src/game`, `src/world`, `src/entity`), and world generation, meshing and fur run in workers. The server (`src/server`) runs the same code without the pictures. Both sides grow the world from the seed, so only changes travel. What a player does shows at once and is confirmed or corrected by the server (`src/net`).

### Fur and ropes

Coats are drawn as shells plus single guard hairs. The movement of long fur is simulated with a small *Neural Deformable Optimizer* after [NeDO](https://github.com/zhojyu/nedo): a neural network that learned to solve the physics step instead of an iterative solver. It is written in Rust (`native/`), compiled to WebAssembly (111 KB with its weights) and takes about a millisecond per step in a worker.

Ropes and the fishing line are solved the same way, by a second set of weights for the same network. A rope is a chain of 24 links with weight, drag, stiffness and friction. It sways in the wind, lies down on blocks and water, and swings along when an animal pulls. Twelve rounds of the network bring it to within a quarter of a millimetre of the exact answer in the middle case and 5 mm in 95 of 100. Should its answer ever not be an improvement, a classic solver takes over for that step. Three ropes cost 0.15 ms per frame.

The collar of a dog or a cat is three such ropes around its neck, dyed and tied together with knots: two at the sides, and one across the throat that carries the tag. The way they take is measured on the wearer's own body: over its fur, pressed down as by a rope that is pulled tight. When their wearer runs, stops or shakes itself they slide a little on that, but neither sink in nor lift off (`src/entity/collar.ts`).

The weights were trained from scratch on simulated fur and ropes, because the authors of NeDO release their own for non-commercial research only. To train again (about 12 minutes on a desktop processor for the fur) and rebuild:

```sh
cd native/train
uv run --with torch --with numpy python train.py
uv run --with torch --with numpy python export.py weights.pt
uv run --with torch --with numpy python train.py --ropes --out ropes.pt
uv run --with torch --with numpy python export.py ropes.pt --ropes
cd ../.. && npm run wasm      # needs Rust; rustup adds the wasm32 target by itself
```

### Tools

| Command | |
|---|---|
| `npm run bench -- --q high --size 3840x2160 --vsync` | frame rates in demanding places, needs a running server and Chrome |
| `npm run shot -- out.png "play=creative&seed=7&time=0.4"` | a screenshot |
| `node tools/crowd.ts localhost:4270 32 30` | sends simulated players to a server and measures it |
| `node tools/map.ts 7 4096 map.png` | draws a map with all villages, 4096 blocks wide and with the place 0, 0 in its middle. Takes a seed or the file of a world, such as `worlds/world.tussock`, and lists where the villages are |
| `npm run textures` | rebuilds the textures from their sources (Python, downloads scans) |

The address takes parameters for jumping straight into a throwaway world: `?play=survival` or `creative`, `seed`, `time` (0 to 1), `x`, `y`, `z`, `yaw`, `pitch`, `peaceful`, and `q=low|medium|high|ultra|auto`.

## Credits

- Photo-scanned textures from [Poly Haven](https://polyhaven.com) (CC0), combined with generated ones by `tools/build_textures.py`
- NeDO by Jingyu Zhou, Chenyang Zhou, Junjie Cao, Miles Macklin and Anka He Chen (Apache 2.0, see [native/NOTICE](native/NOTICE))
- AgX tone curve by Troy Sobotka, polynomial fit by Benjamin Wrensch
- Sky model after Sébastien Hillaire (2020), ambient occlusion after Jorge Jimenez and others (2016)
