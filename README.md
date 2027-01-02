<img src="assets/icon.svg" width="64" height="64" alt="">

# tussock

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
| ![A living room with a fire, bookcases and a cat on the sofa](docs/salon.jpg) | ![A cat and two dogs in the seats they like best](docs/lounge.jpg) |
| ![Gliding over a lake behind a rocket](docs/gliding.jpg) | ![Fireworks over the same lake at night](docs/fireworks.jpg) |
| ![A thunderstorm over a homestead at night](docs/storm.jpg) | ![Snow falls on a fir wood](docs/snowfall.jpg) |
| ![A nether portal among maples](docs/portal.jpg) | ![The dragon of the End is healed by a crystal](docs/end.jpg) |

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
| Space | jump, swim up, climb; with elytra on: again in the air to glide; twice to fly in creative mode; on a horse: hold and let go to leap; on a pegasus: take off and climb |
| Shift | sneak, never step off an edge; get up from a seat, out of a boat or cart, off an animal; on a pegasus in the air: come down |
| W twice, Ctrl or R | sprint |
| Left mouse | dig, attack; on an animal of your own: tell it to stay, or to come along again |
| Right mouse | place, use, eat, stroke a dog or a cat, sit down, get in or on, tie a rope, draw the bow, hold up the shield, light a rocket, touch a waystone |
| Middle mouse | pick the block in view |
| 1 to 9, wheel | choose what to hold |
| F | swap your hands; in the satchel: put what is under the pointer into the left one |
| E | satchel and crafting |
| R, U, A in a window | show how the thing under the pointer is made, what it is good for, or keep it at hand |
| Q | drop one, with Ctrl all |
| F1, F2, F3, F5 | hide the interface, save a picture, show numbers, see yourself |
| T | write to everybody (when playing together) |
| V | voice chat: turn it on, choose the microphone, make somebody louder or mute them (when playing together) |
| C, X | hold to talk, hold to whisper, once voice chat is on |
| M, N | mute yourself, turn voice chat off and on |
| Tab | see who is here, with distance and ping, and go to somebody (when playing together) |
| Esc | pause |

Phones, tablets, Xbox controllers and VR headsets work as well, each with a section of its own below.

- **World:** endless and made from a seed. 53 regions from lavender fields to snowy maple woods, rivers, caves with magma, ores and crystals, old mines and dungeons among them, villages with a trade in every other house, and homesteads with the people who live in them, each furnished in its own way. Portals lead from there to the Nether and to the End, see below.
- **Things:** 250 blocks, 561 items (every kind of potion counted, furniture not), 338 recipes, nine smithing upgrades, and a list that knows how each of them is made and what it is good for. Tools come in wood, stone, copper, iron, gold, diamond and netherite, armour from copper upwards. There are also a bow and a shield, a fishing rod and a clock, buckets, crates and barrels, signs to write on, bedrolls, flower pots, cake and eight crops to farm, see below. A kiln smelts anything, a forge does ore and a smokehouse food twice as fast, a campfire needs no fuel, and a compost bin turns leftovers into bone meal. Doors, hatches, fences and gates come in every wood, walls in several stones.
- **At home:** sixty pieces of furniture in eight finishes and eight colours, wallpaper, tiles and parquet, thirty-two pictures, see below.
- **On the move:** boats from four kinds of wood for two people, and carts on rails that bend, climb and switch. Drive rails push when they get a signal, sensor rails give one. A trigger rail with a signal throws riders out. Boats also come with a crate, carts with a crate, a kiln as an engine, a hopper or TNT. And elytra with rockets, see below.
- **Finding your way:** the bar above the slots is a compass. A little house on it stands for the place where you wake up. Below ground the number beside it is your height. Waystones take you from one place to another, see below.
- **Creatures:** ninety-one kinds, from the frog to the dragon, see below. None of them ever breaks, takes or places a block.
- **Animals:** can be fed, bred and led on ropes. Many can be won over, and many ridden, across the land, through the sea, over magma and through the air. Wild birds, bumblebees and butterflies come and go on their own.
- **Mining:** iron lies nearly everywhere below ground and takes a stone pick. Diamonds glow faintly and take an iron pick. The first ones lie at a height of 36, most of them at 20 and below, where the number beside the compass turns blue. Gold also takes an iron pick. It lies below 40, and high up in the walls of canyons there is far more of it. Tools made of it dig faster than any other and break soonest, and they take the best enchantments. Up to a height of 10 the caves are full of magma. Long tunnels show more than deep holes. A full set of armour takes 24 ingots or diamonds.
- **Weather:** rain, snow and thunderstorms, see below.
- **After dark:** skeletons, zombies, spiders and others come out where neither the sky nor a lamp gives light, in caves at any time. Wolves hunt in packs, and craglings throw stones. When the sun rises, zombies and skeletons under the open sky catch fire. Everybody else lives on by day. Wolves just leave people alone then, and at night a bone in the hand holds them off. Puffcaps, the red mushrooms on four feet, mean no harm: one that notices you follows you around for about ten seconds out of curiosity, then it goes somewhere else.
- **Modes:** survival, creative, and a peaceful option. A day lasts 20 minutes. Worlds are saved in the browser.

Maps, banners, crossbows for players and horse armour are still missing. Creatures leave what you build intact.

### Exploring the Overworld

Press **F3** to see the region and your coordinates. Try seed **4** for a start among lavender fields. Head south to **X 78, Z 345** for a pyramid in the dunes. Its gate faces south.

| Landscape | New regions |
|---|---|
| Forests | Aspen Glade, Coniferous Forest, Dead Forest, Fir Clearing, Mediterranean Forest, Old Growth Woodland, Ominous Woods, Redwood Forest, Seasonal Forest |
| Fields and scrub | Field, Lavender Field, Lush Savanna, Moor, Prairie, Rocky Shrubland, Shrubland |
| Sand and dry ground | Cold Desert, Dryland, Lush Desert, Scrubland, Volcanic Plains, Wasteland |
| Coasts and wetlands | Bayou, Bog, Dune Beach, Floodplain, Gravel Beach, Muskeg, Wetland |
| Mountains and snow | Crag, Highland, Jade Cliffs, Snowblossom Grove, Snowy Coniferous Forest, Snowy Maple Woods, Tundra |
| Tropical forests | Fungal Jungle, Rainforest, Rocky Rainforest, Tropics |

### Your look

![Twelve people to start from, and the chosen one in front of a lake](docs/looks.jpg)

*Your look* on the title screen, or a click on the person standing there, lets you choose before you play. Start from one of twelve people, six women and six men, or let *Surprise me* decide, and change what you like: skin, eyes, eleven kinds of hair in thirteen colours, beards, seven kinds of clothes from dungarees to a dress or a long coat in sixteen colours, hats, scarf, cloak, glasses, freckles and so on. Drag to turn around. Armour goes on top.

On the page with the [public servers](#public-servers) you can do the same before you join anybody: press the small picture next to your name.

In the game a **mirror** does the same. It is made at the workbench from six planks, two sheets of glass and a bar of copper, stands two blocks tall, and opens the choice with a right click or a tap. It also really reflects: you, your torch, the clouds, and whatever comes up from behind.

Everybody you play with sees your look, and a change at once. The server keeps it with your belongings. What you chose last counts, on whichever computer that was. People who never chose come as one of the twelve. If somebody there already wears their colour they get another one, as long as there is one left.

### Both hands

![Digging for iron with a torch in the left hand](docs/torch.jpg)

The slot to the left of the others is your left hand. A torch in it lights the way while the right hand digs, and others see that light too. F swaps what the two hands hold, on a phone a tap on the slot does.

The left hand also acts, whenever the right one has nothing to do with a click of the right mouse button: it puts up the torch while you hold a pick, holds up a shield next to a blade, or eats. Arrows in it are shot first.

### Looking things up

![What an iron ingot is good for, beside the list of everything there is](docs/recipes.jpg)

Beside every window with slots lies a list of everything there is, like that of the mod *Just Enough Items*. Click something in it to see how it is made, right click to see what it is good for. **R** and **U** do the same for whatever is under the pointer, be it in the satchel, in a crate or in a recipe.

It knows every way in which one thing becomes another: workbench, joiner's bench, fires and alembic, what a block or a creature leaves behind, what settlers and pedlars give for what, what mends a tool, what burns and what rots.

- **Laying it out:** the plus next to a recipe puts what it takes on the workbench or into the satchel's grid, with Shift as often as possible. What you lack is red.
- **Searching:** Ctrl and F. The names that things have in other games work as well, so *furnace* finds the kiln. `@gear` looks on one shelf only, `#planks` for one kind of thing, `-stairs` leaves something out, `iron | copper` takes either. Enter opens the first one found.
- **Keeping something at hand:** A, or the star in its window. It then lies on the left of every window, also tomorrow.
- **Going on:** click whatever a recipe takes, and Backspace leads back. A second click on a tab shows everything that is made there.
- Where a window leaves no room beside it, a magnifier in its corner opens the list. Ctrl and O puts the list away for good, or brings it back.

### Quick hands

Clearing out a satchel takes a few strokes with the mouse, as with the mod *Mouse Tweaks*:

| | |
|---|---|
| Right button held | One of what you hold goes into every slot you cross, and another one each time you come back |
| Left button held | Shares out what you hold evenly among the slots you cross. Begun on a stack with an empty hand, it picks up everything of the same kind along the way |
| Shift and the left button held | Sends every stack you cross to the other side |
| Wheel | Moves one at a time. Down sends it to the other side, up fetches one from there. Over the result of a recipe it makes one batch after the other |

A click with Shift and a double click work the way they always have.

### Waystones

![An old waystone beside the path to a hut, with blossoms and the last light of the day behind it](docs/waystone.jpg)

A waystone remembers whoever touches it, and takes them to every other one they know. They follow the mod of the same name, down to what a journey costs.

| | |
|---|---|
| Old ones | Stand in the square of every village and beside the paths to many homesteads, others out in the open. Nobody knows who put them up. Use one, it begins to shine, and from then on it is on your list. In worlds that exist already they come up as well, as long as nobody has built there |
| Travelling | Use a waystone you know, and it shows the others: where they are, how far off and at what price. That is one point of experience for every hundred blocks, and never more than 27. In creative mode it is free |
| Company | Animals you ride or lead on a rope come along, and so do those of your own that follow you. They have to be within ten blocks |
| Building one | At the workbench: three basalt at the bottom, a warp stone between two ashlar above it, and one more ashlar on top. It asks for a name when you put it up |
| Names | The one who has put up a waystone, or was first at an old one, can give it another name: sneak and use it, or take the pen in its list. The one in the square of a village is called like the village |
| Warp stone | Four crystal shards, four flicker pearls and a silver penny. Hold it up for a moment, and it takes you to any waystone you know from anywhere, at the same price and 128 times. A blow interrupts it |
| Scrolls | Three at a time, from three sheets of paper, two bars of copper and ink. A return scroll takes you to the closest waystone you know. A warp scroll also needs a flicker pearl, and takes you to any of them. They cost no experience, but work only once |

In company everybody has a list of their own, so your friends have to touch a waystone once themselves.

### Villages

![The people of a village among cherry trees meet around its bell in the afternoon](docs/village.jpg)

Most of the open country has a village somewhere: around a square with a well, a fountain, a tree or a market, along streets that follow the hills. Each land builds with what grows there: thatch and plaster among broadleaf trees, sandstone and awnings in the desert, slate and pine in the snow. Smoke rises from the chimneys, and at night you see the lit windows and the lamps along the streets from hills away. New worlds start in sight of a village if there is one. One in fifty has long been left to spiders and zombies.

| | |
|---|---|
| Houses | Cottages, houses, lofts and long halls with a bed for everybody, with shutters and flower boxes at the windows. A smithy, a library, a weavery, a butcher's, a mason's yard, a chapel, a fishery and a hunting lodge, market stalls, gardens, fields, pens and stables. Most of them have a chest with what goes with the trade. In a village nobody minds if you open it |
| Trades | A block makes the trade: compost bin the farmer, barrel the fisher, smithing table, forge or grindstone the smith, lectern the scribe, loom the weaver, stonecutter the mason, alembic the healer, fletching table the hunter, smokehouse the butcher. Put one down near somebody without a trade, and they learn it. Take it away before you have bought anything, and they look for another one, often with other offers. All of these can be crafted |
| The day | They work until the afternoon, then meet around the bell, and at dusk everybody goes home and to bed. Between rounds at their block they also chop, split and saw wood, forage berries, herbs and mushrooms, fish and mend nets, draw and haul water, wash clothes at the water's edge, tend crops and animals, sweep, mend fences, hang wash, paint, play board games, make music and dance. None of it ever breaks or changes a block. Twice a day they get new goods at their block. The iron golem goes from house to house, and a pedlar offers their goods around the bell |
| Names | Every village has one, and you read it when you arrive. Give the waystone in the square another name, and the village is called like that from then on. The scribe knows where the next village is, and says so when you ask what they have for sale |
| Children | Some of those who live there are children. They play all day — catch, hopscotch, skipping rope, hide-and-seek, hoop rolling, wooden swords, skimming stones and flying kites — run home at the bell, and robbers leave them alone. Give two grown-ups bread for one more. A child is born only if there is a bed to spare, and it learns a trade when it has grown up. So more beds make a bigger village |
| The bell | Use it, shoot at it or send it a signal. Everybody runs home and stays there for a while, and robbers within 48 blocks show up through every wall. Smiths sell bells, so you can also found a village of your own |
| Raids | If a band is after you, it follows you into a village as well. It comes from outside, and somebody rings the bell before each wave |

In worlds that exist already villages come up wherever nobody has built or dug yet. A village somebody has seen stays as it is, with everybody in it.

### Crops

![A garden beside a village in the morning: melons, pumpkins, beetroots, potatoes, carrots and wheat between two ditches, with jack o'lanterns on the fence](docs/crops.jpg)

A hoe turns turf and dirt into tilled soil. Whatever stands on it wants light, and near water it grows three times as fast. Bone meal helps everything along but nether wart.

| | |
|---|---|
| Wheat | From the seeds that tall grass leaves behind. For bread, cake and cookies |
| Carrots, potatoes | Sown as they are, and one becomes two to five. Zombies have one on them now and then, and they grow on the fields of villages. Potatoes are better baked, and hardly ever one of them is poisonous |
| Beetroots | Six of them and a bowl make a soup, and they dye wool |
| Pumpkins, melons | The stem stays where it is and bears one fruit after the other beside it, as long as there is room. Pumpkins also lie about in meadows and woods, melons in the jungle |
| Cocoa | Hangs in pods on the great trees of the jungle. The beans grow on any trunk |
| Nether wart | Grows on soul sand, in fortresses and bastions. Nearly every potion begins with it, or with a mushroom as before |

Shears cut a face into a pumpkin. With a torch it becomes a jack o'lantern, as bright as a lantern. Either of them is a head for a golem. Gold makes golden carrots, for horses, for seeing in the dark and for a long walk, and glistering melons, which heal. Pigs, lopkins and hens follow whoever holds what they like. In worlds that exist already all of this grows wherever nobody has built or dug yet. Seeds also lie in chests.

### Mines and dungeons

![A corridor of an old mine, with rails and cobwebs](docs/mine.jpg)

Whoever goes down into the caves comes across what others have left there, by the rules of the original.

| | |
|---|---|
| Abandoned mine | One in every 256 by 256 blocks: corridors with timber and rails, crossings on one or two floors and stairs, all from one large room. Where a corridor meets a cave, planks and pillars or chains carry it across. Most lie at heights between 11 and 54. In the Red Canyon they lie higher, are built of pine, and come out of the slopes |
| Cart with a crate | A few stand at the side of the rails in every mine, with rails, torches, bread, ore and now and then a golden apple or an enchanted book in them. The cart is yours as well |
| Cave spiders | Live where a corridor is full of webs. They are small enough for a gap of half a block, and their bite is poisonous. The spawner is on the floor in the middle of it all |
| Dungeon | A small room of rubble and moss at the side of a cave, with a spawner in the middle and up to two chests along its walls. Zombies in every other one, or else skeletons or spiders |
| Monster spawner | Lets up to four creatures out every ten to forty seconds while somebody is within 16 blocks of it, until there are six around it. Zombies, skeletons and spiders need complete darkness, so a single torch on it is enough to stop them. Break it with a pick for a lot of experience. It cannot be taken along. In creative mode an egg says who comes out of it. Strongholds and fortresses have some, too |
| Cobweb | Holds everybody but spiders, and breaks every fall. A blade cuts it into twine, shears take it whole |

In worlds that exist already there are mines and dungeons too, except where somebody has dug or built in the same place.

### Portals, the Nether and the End

![A nether portal among maples in the evening, around it what has spilled out of the Nether](docs/portal.jpg)

All portals of the original are here, by the rules of the original.

| | |
|---|---|
| Nether portal | A frame of obsidian around an opening of 2 by 3 to 21 by 21 blocks. The corners may be missing. Light it inside with a firesteel or a fire charge, and stand in it for four seconds. In creative mode it takes you at once. Take one block out of the frame and it goes out |
| Obsidian | Comes about where water meets still magma, and takes a diamond or netherite pick. It also lies in the chests of ruins |
| Desert pyramid | Look for twin pillars in the Dunes, Lush Desert and Cold Desert. A hatch beside the glass leads down to four treasure chests. The plate in the middle sets off the TNT below the floor |
| Ruined portal | Stands about everywhere, in the open, half in the sand, under water and in caves, with a chest beside it. Put back what is missing, exchange the obsidian that weeps, and it can be lit |
| Stronghold | Far below ground, with a library, cells and the hall of the end portal. Eyes of Ender show the way: throw one, and it flies towards the closest. Each has a chance of one in five to break |
| End portal | Twelve frames, some of which have their eye already. Fill the rest, and the portal opens. An Eye of Ender is made from a flicker pearl and blaze powder, which comes from the rods of the kindlers in a fortress |
| Exit portal | Opens in the middle of the End when the dragon falls, with its egg on top, and leads back to where you wake up |
| End gateway | One comes up for each dragon that falls, up to twenty of them. It leads to the outer islands, a thousand blocks away, where the chorus grows. A flicker pearl thrown into it takes you as well |
| Bastion | A ruin of blackstone in the Nether, in four kinds: a bridge, stables, houses and a treasure room. Brocks, their guards and razorbacks live in it, and nobody else moves in. In the middle of the treasure room gold lies in a lake of magma, and beside it stands the spawner that the magma slimes come from. Break it and they stay away |
| End city | Towers of purpur on the outer islands, often with bridges from one to the next and higher and higher. The limpets in them guard the chests |
| End ship | Hovers beside many of the large cities. In its hold a pair of elytra hangs on the wall between two chests, two potions stand in the cabin, and the head of a dragon looks out from the bow |
| Ancient city | Lies in the deepest dark, and in its middle stands a frame of reinforced deepslate that looks like a portal. Nobody has ever got it to open, and no tool gets a block out of it. Only the delver lives there, and it hears you |

| | |
|---|---|
| ![The Nether, a sea of magma between red woods](docs/nether.jpg) | ![A wood of warped stems](docs/warped.jpg) |
| ![Kindlers over a platform of a fortress](docs/fortress.jpg) | ![The hall of a stronghold, all twelve eyes in place](docs/stronghold.jpg) |
| ![The way out of the End, with the egg of the dragon](docs/exit.jpg) | ![A gateway to the outer islands](docs/gateway.jpg) |
| ![Brocks on the bridge of a bastion](docs/bastion.jpg) | ![The gold in a treasure room, in the middle of a lake of magma](docs/hoard.jpg) |
| ![An End city, its towers one above the other](docs/endcity.jpg) | ![An End ship with the head of a dragon at the bow](docs/endship.jpg) |
| ![The dragon draws strength from a crystal](docs/end.jpg) | ![The frame in the middle of an ancient city](docs/city.jpg) |

**The Nether** has five regions: wastes, crimson and warped woods, valleys of souls and deltas of basalt. One block there is worth eight at home, so two portals make a short cut. A portal looks for another one close to where it should come out, and only if there is none does it make its own. Water boils away, magma runs further and faster, a compass knows no way home, and a bed blows up. Hollow brocks go for everybody who hits one of them, kindlers and tall black skeletons keep the fortresses, and herons wade in the magma. Now and then a hollow brock comes out of a portal at home, and whatever walks or falls into one goes through as well, animals and things.

**Gold** is what brocks care about. They swap things for ingots, and they leave you alone while you wear a single piece of golden armour. Anything golden that lies on the ground they pick up and keep until they fall. But whoever opens a chest or takes away gold while they watch has all of them against them, armour or not. Gold also lies in the netherrack itself, for any pick.

**Netherite** starts with ancient debris, most often around height 15 in the Nether. Take a diamond pick. Smelt the debris in a kiln or forge, then combine four scraps with four gold ingots. The ingot, a piece of diamond gear and an upgrade template go on a smithing table. The gear keeps its name, wear and enchantments. The table uses up the template, so copy it first with seven diamonds and a block of netherrack. Look for templates in bastions, especially the treasure room.

Netherite gear floats in magma. Each piece of netherite armour cuts knockback by a tenth. For a faster crossing of soul sand and soul soil, trade gold with brocks or search bastions for **Soul Speed** boots and books. An anvil puts the enchantment on your own boots. There are three levels, and running on either surface wears the boots down.

| What to take along | How to use it |
|---|---|
| Ender chest | Surround an Eye of Ender with eight obsidian, or find a chest in an End city. Every Ender chest opens the same 27 private slots for you in all three worlds. They stay safe even when you die or the chest breaks. A pick with Silk Touch takes the chest home whole |
| Spectral arrow | Set glowstone dust above, below and on either side of an arrow to make two. A hit outlines the target through walls for ten seconds. Keep them in your other hand to use them first. Even a bow with Infinity spends them |
| Chain | Put an iron nugget above and below an iron ingot. Place the chain against a wall to run it sideways, or hang it from a ceiling and put a lantern below |
| Lodestone | Use one to put a diamond on the compass pointing to it in that world, even in the Nether. Use it again to clear the mark, or mark another stone instead. Look for one at a bastion bridge or surround an iron ingot with eight chiseled bricks |

**In the End** the dragon waits over ten pillars of obsidian. The crystals on top heal it as long as they are whole, and two of them are in a cage. Hit one, with an arrow for example, and it goes off, which hurts the dragon if it was just drinking from it. For the first dragon there is more experience than for anything else. Four crystals of your own, one at each side of the portal, call it back. Lankins stand about everywhere, and below there is nothing: whoever falls does not come back.

On a server everybody goes through on their own, and the list of players says who is in which world. Worlds that exist already have all of this too, except where somebody has built: there no bastion and no End city comes up. No creature lights a portal, sets off a crystal or breaks anything there either.

### Furniture

![A living room in the evening: a fire, a sofa with a cat on it, and bookcases up to the ceiling](docs/salon.jpg)

Sixty pieces of furniture turn a house into a home, most of them in eight finishes from birch to ebony and in eight colours, many in several styles. They are made at a **joiner's bench**, which itself takes a bar of iron, three planks and two sticks at the workbench. It turns every piece around in front of you, lets you choose finish and colour, and says what that takes: mostly planks, wool and a little copper. In creative mode all of it lies under *Home*. It fits into houses that stand already.

**Homesteads come furnished.** Whoever finds one walks into a kitchen, a study, a music room, a bathroom or one of seven other kinds of household, with its own colours, wallpaper, floor, lamps and pictures. Hardly any two are alike, and all of it is yours to take apart. About one in seven is a poor hut under thatch, with boarded windows, moss on the walls and nothing in it but what its people need to live. Homesteads that somebody had found before this version stay as they were.

| | |
|---|---|
| ![A music room in a homestead, with a gramophone, a long red sofa and wallpaper](docs/homestead.jpg) | ![A poor hut with boarded windows and nothing but a bed, and its owner in patched clothes](docs/hut.jpg) |

| | |
|---|---|
| ![A kitchen in the blossom wood, with cakes on the table](docs/kitchen.jpg) | ![A study at night, with a desk between bookcases](docs/study.jpg) |
| ![A bedroom by the lake in the morning](docs/bedroom.jpg) | ![A bathroom at dusk](docs/bath.jpg) |
| ![A hall with columns, a piano and a gramophone](docs/hall.jpg) | ![A cat and two dogs in the seats they like best](docs/lounge.jpg) |

| | |
|---|---|
| Seats | Chairs, stools, benches, armchairs, sofas, poufs, and a rocking chair that rocks. A right click sits you down, and everybody else sees you sitting there. Several sofas side by side become one, around corners too |
| Tables | Dining tables, coffee tables, writing desks, nightstands. Side by side they become one as well, and a carpet used on one is a tablecloth |
| Storage | Cabinets, drawers, wardrobes, wall cupboards. A bookcase shows as many books as you have put in. Shelves, glass cabinets, plates and frames show the things themselves, whatever you put there |
| Kitchen and bath | Counters that join into one worktop, a sink with running water, a cooker, an icebox. A bathtub to lie in, a washbasin, a privy, towels |
| Lamps | Twenty-seven kinds for table, floor, wall and ceiling, from a candle to a chandelier. A click switches them on and off |
| Beds and textiles | Beds, two side by side make a wide one. Curtains to draw. Rugs that become one with a border around it, and furniture stands on them. Baskets for dogs and cats |
| Pictures | Thirty-two, most of them painted from places in this world. Hang the same one several times and it becomes one large picture, up to four by four |
| Decoration | Vases for the flowers you pick, eight house plants, clocks that show the time, fireplaces, an aquarium with fish, folding screens, columns, a globe, a tea set. A gramophone has four records, and a piano sounds the key you point at. Next to each other, pianos get more octaves |
| Walls and floors | Wallpaper in four patterns, paint, tiles, panelling, parquet and marble go on top of the blocks that are there. A click covers one side of a block, and the whole wall or floor if you sneak. Shears take it off again |

Whatever you break drops, with all that was in it or on it.

### Creatures

![A dragon on its ledge in the High Fells](docs/dragon.jpg)

Ninety-one kinds live here, with a counterpart to every creature of the game that made this genre famous. Only the one that creeps up and explodes is missing, on purpose. **None of them breaks, takes or places a block**, and neither does anything they throw, spit or breathe. A test lets every kind loose among one of every block to make sure. Two old habits remain: drumlins and shagbrows graze, and crops grow faster where bees pass by.

| | |
|---|---|
| ![Settlers in front of their house, with their cat and an iron golem](docs/settlers.jpg) | ![A spider leaps, zombies and a lankin behind it, seen by torch light](docs/night.jpg) |
| ![Ember herons on magma, a kindler and two brocks](docs/depths.jpg) | ![Reef fish, a pufferfish, a turtle, a nautilus and dolphins](docs/sea.jpg) |
| ![Pandas with their reed](docs/pandas.jpg) | ![Goats and llamas high up](docs/goats.jpg) |
| ![A pedlar with two pack llamas](docs/pedlar.jpg) | ![The barrow king rises next to a campfire](docs/king.jpg) |
| ![Sporebrows and frogs in the marsh](docs/marsh.jpg) | ![A camel with its calf](docs/camels.jpg) |

**An open door lets everybody in, a closed one holds them out**, friend and enemy alike, and gates do the same. Stout ones like horses and spiders draw in their sides on the way through. Only what is taller than the doorway stays outside, like an iron golem or a camel. Settlers and pedlars are the only ones who open doors themselves, and they close them again. An animal of your own comes in after you, and waits outside while the door is closed.

**Your own animals stay where you tell them to.** That takes a left click on them, from up to six metres away, and another one lets them come along again. It works for dogs, cats, parrots, horses, pegasuses, donkeys, mules, llamas and nautiluses, whatever you hold in your hand, and never hurts them: in a fight, the blow goes past them. A dog or a cat that is told to stay looks for something soft within seven blocks and lies down there: its basket, a sofa, an armchair, a bed, wool, a rug, or wooden stairs that lead nowhere, which many a sofa is built from. If there is nothing of the kind, it sits down on the spot. On a phone, tap the animal and choose.

Now and then they take a nap without being told: in their basket or on a rug before the fire. Cats do so wherever they please.

**By day, on land**

| | |
|---|---|
| Cat, ocelot | Most homesteads have a cat, and some stray through the marsh. Each raw fish has a chance of one in three to win it over. A right click strokes it, and it purrs; one that is not yours lets you if you sneak up on it. A left click tells your own cat to stay, and another one to come along. It brings you something in the morning, and nightkites do not dare to dive near it. Ocelots in the broadleaf woods only lose their fear |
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
| Dolphins | You swim faster next to them. Give one a fish and it leads you to a homestead |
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
| Skeletons | Shoot an arrow every three seconds, through grass and flowers too, and run from wolves, which cannot leave a bone alone. In the snow their arrows slow you down, in the marsh they poison. By the magma there are tall black ones with blades, and now and then one leaves its skull behind |
| Zombies | The drowned come out of the water, those from the snow throw ice, and mummies wait in the dunes and make you hungry. Settlers whom they bite are moonstruck, until a flask of weakness and an aurora apple or the light of the sun gives them their own mind back |
| Spiders | Leap at you and climb walls. In bright daylight they leave you alone. Small venomous ones live in the caves, and fit through a hole of one block |
| Slimes | Fall apart into smaller ones. The brimstone jelly is harmless: give it a block and knock it about like a ball |
| Witch | Stops ten blocks away and throws a flask every three seconds: slowness if you are far off, poison if you are healthy, now and then weakness if you stand next to her, and harm otherwise. When she is hurt, burns or falls behind she takes a potion instead, and does not throw anything until the bottle is empty |
| Nightkites | Come for those who have not slept for three nights |
| Lankin | Tall, thin and peaceful, as long as you do not look it in the face |
| Gnarl | Birch woods. Moves only at night and while nobody is looking, and nothing hurts it. Fell the tree it belongs to |
| Dust devil | Dunes and canyons. Leaps about in long arcs, throws gusts of wind and sends arrows back |
| Delver | Sleeps under some places far below. It is blind, hears every step and is stronger than you. You get three warnings. Once it has been quiet for a minute, it leaves |

**Deep down by the magma, and in the Nether**

| | |
|---|---|
| Brocks | Leave you alone if you wear something made of gold, and swap things for gold ingots. Open a chest or dig up gold in front of them, and that is over. Their guards make no exceptions |
| Ember heron | Walks on magma. With a saddle it takes you along |
| Kindler, razorback, cave limpet | The first throws embers, the second tosses you into the air, and what the third shoots makes you float. The third lives in End cities too. Two of its shells and a crate make a shulker box: it can be dyed, and it keeps what is in it when you carry it away |
| Dirge, lilt | A dirge drifts over dunes and canyons at night, but never over places where people have built. Its balls of fire can be struck back. Its tears and moss make a dry lilt. Put into water, that grows into a good-humoured cousin, which likes snowballs and carries you through the air in a harness. Friends can stand on its back and come along |

**People, golems and robbers**

![The goods of a scribe](docs/trade.jpg)

| | |
|---|---|
| Settlers | Two or three grown-ups live in every homestead, some of them with a child, and about a dozen in a village. In a poor hut they go barefoot in patched clothes. They work, go about village errands and play by day and sleep at night, and close every door they open. Those without a bed doze in a free chair if there is one, or else sit down along the walls, each in a place of their own. Right click shows what they buy and sell for silver pennies. Farmer, fisher, smith, scribe, weaver, mason, healer and hunter each have their own goods, and so has the butcher in a village, new ones twice a day, and the more you trade with one, the more they offer. Whoever attacks them only knocks them down for a while |
| Pedlar | Comes by on some mornings with two llamas and things that are hard to find, and stays for forty minutes, in the square if there is a village |
| Iron golem | Four blocks of iron in the shape of a T, and a lantern or a pumpkin with a face on top. Protects homesteads and villages and everybody in them. Its arms reach no higher than its head: three blocks above it, on a tower for example, you are safe from it |
| Snowman | Two blocks of packed snow, and a flower pot or a pumpkin with a face. Throws snowballs at whatever comes at night |
| Copper porter | A block of copper, and a flower pot or a pumpkin with a face. Carries things out of barrels into the crates where they belong |
| Pixie | Meadows, birch and blossom woods. Give it something, and it brings you more of the same |
| Bands | From the sixth day on, bandits with crossbows and marauders with axes roam the land. If you beat their captain, the others follow you to the next homestead or village in four waves, with a warlock and later on a war ox. The third wave brings three witches, who throw healing flasks at the others and only turn on you when you hurt them or nobody else is left. Help the settlers, and they ask for less for a day and give you presents |

**Two giants**

| | |
|---|---|
| Dragon | Circles over the highest summits of the High Fells and warns you once. Now and then it lands to rest, and there it can be reached. It leaves a heart, a lot of experience, and elytra for everybody who fought it, and after 20 days another one moves in |
| Barrow king | Hang three soot skulls over a campfire in the open. He spits skulls from three mouths. His crown makes whoever wears it swift, strong and fireproof |

In peaceful worlds everything that hunts people stays away, and the dragons leave everybody alone. In creative mode there is an egg for every kind. Worlds that exist already get the newcomers where somebody comes by again, but no settlers in a house in which somebody has built or broken something.

### Companions, mounts and ropes

![Over a lake on the back of a pegasus](docs/pegasus.jpg)

| | |
|---|---|
| Wolf | Lives in packs in the woods (broadleaf, birch, maple, pine) and in the snow. By day it leaves people alone unless somebody strikes it, which brings the pack down on them. At night it hunts them, and more packs come by, which move on in the morning. Click on one with bones: it eats every one of them, and each has a chance of one in three to make it your ally, even in the middle of an attack. An ally sits down first. A right click strokes it for as long as you hold the button: it closes its eyes and wags its tail. A left click tells it to stay, and another one to come along. It catches up when you get too far ahead and goes for whatever you fight. Meat heals it, and two well-fed ones have pups. Flowers, ferns and coal recolour its collar, and six armadillo plates make armour for it |
| Bones | Left behind by skeletons, wolves, shagbrows and pigs, found in the crates of homesteads and on the hook of a fishing rod |
| Horse | Lives in open country. Click on it with apples: each one makes it trust you more, and after seven at the most, usually two or three, it is yours. Aurora apples and golden carrots work faster, wheat more slowly. Or climb on with an empty hand and let it throw you off until it stops doing so. Under a saddle it goes where you look, at a walk, trot, canter or gallop, and at most 7 to 13 m/s depending on the animal. It wades through shallow water and swims through deep. Hold Space and let go to leap, 1 to 5 blocks high. Its hearts take the place of the food bar while you ride |
| Pegasus | A white horse with wings, and hardly anybody has ever seen one. On average it takes eight sunny days in meadows, among blossoms or in the High Fells until one comes down out of the sky, and a good deal longer elsewhere. It grazes there for three days and then flies on. It takes to the air as soon as somebody comes within nine metres, half as far if they sneak. Only a sky apple brings it to you and wins it over: one to four of them, mostly one or two. Apples, wheat and climbing on do not help. Under a saddle it goes like a horse, and it flies. Space takes off, and so does looking up at a gallop. In the air ahead means where you look, up and down as well, at 11 to 16 m/s. It stays where it is when you let go of the keys. Point it at the ground, or hold Shift, and it lands softly. Nobody gets off in mid-air, and neither of you is ever hurt by a fall |
| Sky apple | An aurora apple with two kite membranes, a wind charge and four feathers at the workbench. Nightkites leave the membranes behind, and dust devils the wind charges. In peaceful worlds a cat brings a membrane now and then, and some pedlars sell wind charges. Whoever eats one falls softly for a minute |
| Pig | Needs no taming, only a saddle. A good deal slower than a horse |
| Saddle | Two bars of iron and three hides at the workbench, or found in homesteads. Shears take it off again. It also fits pegasuses, donkeys, mules, camels, ember herons and nautiluses |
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

### Weather

Clouds gather, the light fades, and then it rains for 10 to 20 minutes. Now and then a thunderstorm grows out of it. In a new world the first rain comes after 7 to 33 minutes, and later on it stays dry for up to two and a half hours, as in the original. Over dunes and canyons nothing ever falls. Where the land is white, and high up in the mountains, it snows instead.

| | |
|---|---|
| Rain | Puts out burning creatures, people and arrows, and keeps fields wet without a pond. Fish bite sooner. Bees stay at home, butterflies hide, and few birds are about. It hurts lankins, kindlers, ember herons and snowmen, and in it the sun sets fire to nobody |
| Snow | Covers the land and the trees while it falls, and melts away afterwards. On what you have built it stays, one layer deep, except near a lamp. A shovel clears it away |
| Thunderstorm | Dark enough for some of the creatures of the night to come out by day. You can sleep through it at any hour, and in the morning the sky is clear |
| Lightning | Strikes somewhere within 128 blocks about three times a minute, and goes for whoever stands out in the open there. It costs two and a half hearts and sets you on fire for a moment, but under a roof nothing happens to you. A pig it hits becomes a hollow brock, and a sporebrow changes its colour. It never breaks a block and burns nothing down |

Thunder takes its time: count three seconds for every kilometre.

In creative worlds, also on a server, `/weather clear`, `/weather rain` and `/weather thunder` in the chat (**T**) change it for everybody.

### Wings, fireworks and TNT

![Gliding over a lake behind a rocket](docs/gliding.jpg)

Elytra carry you exactly the way they do in the game that made this genre famous: the same glide, the same speed in a dive, the same pull of a rocket. A test checks every step against its formulas.

| | |
|---|---|
| Get elytra | Beat a dragon on the summits of the High Fells. Everybody who struck it gets a pair. Another one hangs in the hold of every End ship. In creative mode they are in the satchel |
| Take off | Wear them instead of a coat. Jump, or step off somewhere high, and press jump again in the air |
| Steer | You go where you look. Down gains speed, up turns it into height. Level flight carries you about ten blocks for each one you sink. The keys for walking do nothing |
| Rockets | With one in either hand a right click pulls you along at 33 blocks a second, for one to two and a half seconds depending on the gunpowder in it. Hold the button and the next one is lit when the last has burnt out. Take rockets without a star: one with a star bursts right beside you |
| Land | Pull up just before the ground. Flying into a wall hurts, and the faster you are, the more |
| Mend | They last for seven minutes in the air and stop carrying before they fall apart. Kite membrane mends them on an anvil, and so does a second pair |

| | |
|---|---|
| Gunpowder | Left behind by puffcaps, witches and dirges, and sold by pedlars |
| Rocket | Paper and one to three gunpowder make three. The more gunpowder, the longer it flies. Up to seven stars go in as well. Set one off from the ground, out of a dispenser, or in your hand while you glide |
| Star | Gunpowder and up to eight dyes: flowers, fern, glow ink, coal, lapis lazuli. An ember rod makes the ball large, a gold nugget turns it into a star, a soot skull into a skull and a feather into a fountain. A crystal shard makes it twinkle, a diamond gives it trails. Mixed with a dye once more, a star fades to that colour |
| TNT | Five gunpowder and four sand. A firesteel, a signal, a burning arrow or another blast lights it, and after four seconds it goes off. Everything it breaks lies there to be picked up. Under water it breaks nothing. No creature ever sets it off |
| Wind charge | Dust devils leave them behind, and some pedlars sell them. Throw one at your feet, and it carries you six blocks up, or nine if you jump at the same moment. Coming down again does not hurt, unless you land lower than you started. Whoever else is close is thrown back, and a horse leaps along with its rider. Boats, carts and lit TNT are blown away as well. Doors, hatches and gates swing unless they are of iron or a signal holds them, levers and buttons switch, and candles go out, all of that also behind a thin wall. Hold the button, and you throw one after the other. Dispensers shoot them too, and the gust of a dust devil can be struck back |

### Enchanting and potions

![An enchanting table between bookshelves in the evening, its book open, next to it an alembic and an anvil](docs/enchanting.jpg)

Digging ore, smelting, breeding, fishing and fighting give experience. It is spent on enchantments, which make weapons, tools and armour better. There are 32 enchantments, including Soul Speed and the Curse of Vanishing.

| | |
|---|---|
| Enchanting table | A book, two diamonds and four basalt. It makes three offers for a thing or a book, paid with levels and one to three lapis lazuli. Up to 15 bookshelves two blocks away from it make them stronger |
| Lapis lazuli | Comes out of a blue ore that takes a stone pick, most of it between a height of 16 and 44 |
| Anvil | Mends things with what they are made of, joins two of a kind, lays the enchantments of a book on them, gives names. It wears out |
| Grindstone | Joins two worn things for free, or takes enchantments off and gives some of their experience back. Curses stay |
| Alembic | Brews three vials at a time over coal. It names what each ingredient does |

| Weapon | What can be on it |
|---|---|
| Blade | Sharpness, Smite against the undead, Bane of Arthropods against spiders and insects, which it slows down as well, Knockback, Fire Aspect, Looting and Sweeping Edge |
| Axe | Efficiency, Fortune and Silk Touch, and out of a book also Sharpness, Smite or Bane of Arthropods |
| Bow | Power, Punch, Flame and Infinity |
| Harpoon | Impaling against whatever lives in water, Loyalty, which brings it back after every throw, Riptide, with which it pulls you along while you are in water or out in the rain, and Channeling, with which it calls down lightning on whomever it hits in a thunderstorm |
| All of them | Unbreaking, and Mending and the Curse of Vanishing, which no table offers: such books are found, fished up or bought |

A blade that had time for a full blow cuts a wide arc and also hurts those who stand next to the enemy, but never pets, settlers, pedlars or golems.

Potions heal, harm, speed up, slow down, let you see in the dark or breathe under water, and so on. A crystal shard makes them stronger, thrum dust makes them last longer, and gunpowder turns them into flasks to throw. Milk ends every effect.

### Circuits

![Signal lines, a repeater, a piston and lamps](docs/thrum.jpg)

*Thrum* is a violet mineral found deep down, mined with an iron pick or better. Its dust, laid on the ground, carries a signal for 15 blocks.

| | |
|---|---|
| Give a signal | lever, buttons, plates and scales, thrum torch, thrum block, sensor rail, watcher (sees a block change), daylight plate |
| Change it | torch (turns it around), repeater (refreshes, delays, holds), comparator (compares, subtracts, reads how full a crate is) |
| Obey it | lamp, piston and sticky piston, doors, hatches and gates, dispenser, dropper, hopper, chime, TNT, drive rail, trigger rail |

Pistons move up to twelve blocks, resin blocks take their neighbours along. The recipe book in the workbench marks what the satchel has the materials for.

## On a phone or tablet

Open [a public server](https://tussock.capaj.workers.dev) in the browser of the phone, or start your own (see below) and open the address it shows. The game notices fingers by itself; a mouse or a finger can take over at any time. With an Xbox controller connected its buttons leave the screen, see [With a controller](#with-a-controller).

| Touch | Does |
| --- | --- |
| Stick on the left | Walk |
| Drag anywhere | Look around |
| Tap the world | Build, use, open, get in, strike what is under the finger, touch a waystone. While you glide: light the rocket in your hand |
| Tap your own dog, cat or parrot | A bubble over its head asks what it is to do: **Pet** and **Stay**, or **Pet** and **Follow** if it is staying already. The parrot only has the second one. A tap on a horse still gets you on; keep the finger on it for **Stay** and **Roam** |
| Keep a finger on it | Dig. With a bow in hand: draw it. With a shield: hold it up. With food: eat, or feed the animal under the finger. With a warp stone or a scroll: travel |
| Upper arrow | Jump, swim up. With elytra on: again in the air to glide. Twice: fly (creative). On a horse: hold and let go to leap. On a pegasus: take off and climb |
| Lower arrow | Sneak until the next touch. In the air and in water: down, on a pegasus as well. In a boat or cart, on an animal: get off |
| Double arrow | Sprint |
| Slots | Choose. Keep a finger on one to drop it |
| The slot to their left | Your left hand. Tap it to swap hands |
| Three dots | Satchel and crafting |
| Top | Change the view, see who is here and go there, write, turn on voice chat (all three with others), pause |
| Microphone on the right | Once voice chat is on: tap it to mute yourself or to be heard again. With *While I hold the button* chosen in the window: hold it to talk |

In the satchel a tap takes and puts, dragging moves, tapping twice sends across, and a resting finger takes half or puts one by one. The magnifier in the corner opens the list of everything: tap something to see how it is made, and keep the finger on it to see what it is good for. Single blocks are climbed without a jump; the settings can turn that off.

Android goes full screen with the first touch. iPhones only allow that from the home screen: Share, then "Add to Home Screen".

## With a controller

Connect an Xbox controller to the computer, the phone or the tablet, by Bluetooth or cable, and press a button on it: browsers tell nobody about it before that. From then on the buttons for fingers are gone from the screen, and in menus and windows the bottom right corner says what A, B, X and Y do.

| Controller | Does |
| --- | --- |
| Left stick | Walk. Pressed: sprint |
| Right stick | Look around. Pressed: pick the block in view |
| RT | Dig, attack |
| LT | Place, use, eat, get in or on, draw the bow, hold up the shield |
| A | Jump, swim up; with elytra on: again in the air to glide. Twice: fly (creative). On a horse: hold and let go to leap |
| B | Sneak until the next press. In the air and in water: down. In a boat, a cart, a saddle or a seat: get out |
| X | Swap your hands |
| Y | Satchel and crafting |
| LB, RB | Choose what to hold |
| Cross | Down: drop one, held: more. Up: see yourself. Right: write (with others). Left: hold it to talk, or mute yourself, once voice chat is turned on in the menu |
| View | See who is here, go there with A, mute somebody with X (with others) |
| Menu | Pause |

In windows the cross or the left stick goes from slot to slot, LT and RT to the next group of them, LB and RB turn the pages and the right stick scrolls. A takes and puts, X does so with half or with one, Y sends across, B closes. In the list of everything, beside the slots, A shows how something is made, X what it is good for, Y keeps it at hand, and B leads back. *Stick speed* in the settings changes how fast the view turns.

A mouse, a key or a finger can take over at any time, and the controller takes over again when it is used. Unplugged, or with an empty battery, it pauses the game. Other controllers work too if the browser knows how their buttons are arranged.

What browsers do not allow a controller is to turn on sound and full screen: one tap, click or key does that. Firefox only hands controllers to pages that came over https or from the same computer, so with it they work on the public servers, and on one in the local network at its https address (see below).

## With a VR headset

![An open satchel in the air, one hand pointing at it, the display on the other wrist, and a meadow behind it all](docs/headset.jpg)

Put on a Meta Quest 3, open [a public server](https://tussock.capaj.workers.dev) in its browser, join it as on any other device and press *Play in VR*. You stand in the same world as everybody else, and the two controllers are your hands. There is nothing to install: the browser of the headset does all of it (WebXR). It works just as well with a world of your own, and with a server in the local network at its https address (see below).

The first time you enter a world in VR, point at one of the two pictures and pull a trigger to choose how to mine and fight. You can change your choice in **Settings → Mining and fighting in VR**.

- **Button mashing** is easier on your arms and shoulders. Aim with your main hand. Hold the trigger to mine or tap it to attack.
- **Full hand swings** take more effort. Leave room to swing. Strike the block with the head of your pickaxe or hit an enemy with your blade. Pull back between blows. Each impact counts once, and resting a tool against a block does no extra work. With an empty hand you can punch.

| Controller | Does |
| --- | --- |
| Left stick | Walk. Pressed, or pushed all the way: sprint |
| Right stick | To the side: turn. Pressed: sneak, and again to stop |
| Right trigger | Mine and attack in button mode. Tell a pet to stay or follow in either mode |
| Left trigger | Place, use, eat, get in or on, draw the bow, hold up the shield |
| Grips | Choose what to hold, one place further with every squeeze. Your belt shows for a moment where you are |
| A | Jump, swim up, climb. Twice: fly (creative). On a horse: hold and let go to leap |
| B | Held: a ring with everything else, such as the menu, writing, voice chat, who is here, turning around, and dropping things. Lean towards one of them with your hand, or push a stick there, and let go |
| X | Swap your hands |
| Y | Satchel and crafting |
| Meta button | Held: begin anew where you stand. That tells which way is ahead, and how tall you are |

- **Your hands** let you place blocks, use things and aim a bow wherever you point, even when you look elsewhere. A torch in one of them lights the place where that hand is.
- **Your body** counts, too. Crouch down to sneak, hop to jump, lean around a corner. If you sit down in the middle of it all, hold the Meta button once, or you go on sneaking. Whoever would rather sit in a chair can do all of it with the buttons.
- **Your wrist:** look at the back of the left one as if at a watch. It shows what you carry, how you are, the time and the compass. Air under water, and food when it runs low, also show up in front of you.
- **Windows** hang in the air in front of you. Point at them with the right hand: its trigger clicks and drags like the left mouse button, A like the right one, and with the left grip held a click sends things across. The right stick scrolls, B closes. Where there is something to write, a keyboard lies below, and both hands can write on it. In front of a mirror the window opens beside you, so that you can see what you put on.
- **What feels right** is different for everybody: turning smoothly or in steps and how fast, walking to where you look or to where your left hand points, dark edges while you move, digging with the left hand, mining and fighting by swinging, and how large everything is that you read. All of that is in the settings. The size has one of its own there, 120 % to begin with, because letters that are easy to read on a screen are small in a headset.
- **Voice chat** needs a microphone, and the browser cannot ask you for one while you are in VR. Turn it on before you press *Play in VR* and it goes on in there. If you have allowed it once, the ring turns it on as well.
- **Like an app:** *Add this page to your library* in the menu of the Quest's browser puts the game among your apps.

On a Quest the game aims for 72 pictures a second. When it cannot keep up, the world first gets a little coarser at the edge of the view, then grass, leaves and fur thin out, and only then the whole picture loses sharpness. If it is the processor that cannot keep up, the picture stays sharp and only has less in it. Whoever does not get a new picture in time feels sick, so that is what the game avoids first of all. Afterwards the button in the menu tells how many pictures a second it was and whether both eyes were drawn together (multiview) or separately.

**As an app.** `tools/headset` packs the game for the store of Meta. The app opens this very site, only without a browser around it: you put it on and stand in front of a board that lets you go on in your last world, begin a new one, or join one of the public servers. When you leave a world you are back there. Whatever it has fetched once it keeps, so your own worlds open without a network, too. It has no voice chat, because it never asks for the microphone.

A headset on a computer (through SteamVR, for example, with Chrome or Edge) shows the same button and gets a finer picture. Others that have a browser with WebXR and two controllers should work, too. So far most of this has only been tried with a simulated Quest 3 and its controllers.

## Playing together

There are two ways: a public server on the internet, or one of your own in the local network.

### Public servers

[tussock.capaj.workers.dev](https://tussock.capaj.workers.dev) lists the open servers and creates new ones, with nothing to install on either side. A new server has a link; whoever opens it says what they are called, picks a look if they like, and is in.

![Choosing what to look like before joining, on a deck at a lake](docs/wardrobe.jpg)

- **Creating one:** name, public or hidden, survival or creative, 4, 8 or 16 players, whether they can hurt each other, and whether they can talk. The picture shows the real hills the world will start in, *Other hills* rolls new ones. Either kind may have a password.
- **Hidden servers** are in no list, neither on the page nor in the game, and only their link leads to them. If a server is hidden from the start, its link ends in 11 random characters instead of 6, and search engines are told to leave every hidden one out. Its owner can switch between public and hidden at any time under *Settings*; the link stays the same, so whoever knew it before still gets in. How many people are playing in total counts those on hidden servers, too, without saying where.
- **Finding one:** the list has 20 servers on a page and goes by the people who are there right now, by ping, or by the hours that all players together have spent in the world. Ping is measured from your own computer. Servers in the same data centre are equally far away, so one of them answers for all.
- **Owner:** the browser that created it. It finds the server under *Your servers*, where it can be renamed, hidden, locked, silenced, deleted, or used to kick, ban and unban players, and needs no password. *Copy the link for owners* makes another browser an owner as well; without such a link nobody can prove any more that the server is theirs.
- **In the game** an owner can kick, ban and unban players straight from the player list (Tab), or say `/list`, `/kick name`, `/ban name`, `/pardon name`, `/bans` and `/free name` in the chat.
- **Names** belong to the browser that came with them first, so nobody can take what somebody else has gathered. After a change of computer, `/free name` lets the next one have it.
- **Sleep:** a server sleeps while nobody is on it, and wakes up with its world as soon as somebody comes. A server nobody has ever visited is deleted after two days. After 14 days without a visit, a played world moves to private R2 storage and returns automatically when a player joins. After 30 days it leaves the public list. Its link still works.
- **Limits:** all servers together are awake for 100 hours a day and 20 at a time, and everybody can create 8 a day, not counting those they delete again. Creation pauses at 3,000 unarchived servers. Restoring an existing server is still allowed at that limit. The numbers are in `wrangler.jsonc`.

### Voice chat

![Friends around a fire at dusk. A sign beside two of the names shows who is talking](docs/voice.jpg)

You can talk to whoever is near, and the closer you are, the louder you hear each other. Press V, turn it on and let the browser have the microphone. From then on hold **C** to talk or **X** to whisper. Distances and keys follow the mod Simple Voice Chat as far as browsers allow, and both keys can be changed.

- **Distance:** a voice carries 48 blocks and a whisper 24, fading evenly down to nothing. It comes from where somebody stands, so you can find them by ear. Walls in between swallow a part of it, the high notes first. In caves voices echo, and under water they sound dull.
- **Without a key:** choose *When I speak* in the same window. You are muted to begin with, M changes that, and a slider says how loud something has to be to count as speech. On a phone or tablet that is the normal way, with a large microphone on the right to tap.
- **Who is talking** has a sign beside their name, a ring around their dot on the compass, and is named in the bottom left corner. The microphone next to it lights up for as long as others can hear you.
- **Muting:** the list of players (Tab) and the window have a loudspeaker beside everybody with voice chat on, and in the window you can also make each of them louder or quieter. The game remembers both by name. Whoever shouts into the microphone is turned down by itself.
- **Nothing unasked:** until you turn it on, nobody asks for a microphone and none of it is loaded. The microphone is let go as soon as you turn it off or leave. The server passes a voice on only to those who stand near enough, and keeps nothing. Whoever hears you could still record you, so say nothing to strangers that you would not say in public.
- **Owners** can switch it off for their server, when they create it or at any time later.

Browsers only hand out the microphone to pages that came over https or from the same computer. On a server in the local network guests therefore need its https address (see below); at the other one, V says so.

### In the local network

Up to 32 people in one world:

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
- **With https:** the server also answers at `https://192.168.1.20:4270`, the same address with an s. Browsers want that before they hand out a headset, a microphone or, in Firefox, a controller. The first time they warn that they do not know this server, which is true, because nobody in a home network can vouch for it: choose *Advanced*, and go on. The certificate lies beside the worlds as `https.pem`. Whoever has one that browsers know puts it there, together with its key.
- **Options:** `--mode creative`, `--seed`, `--peaceful`, `--no-pvp`, `--password`, `--max`, `--port`, `--world` (a file), `--no-voice`, `--hidden`. While it runs, it takes `list`, `say`, `kick`, `ban`, `pardon`, `bans`, `save` and `stop`. From `localhost` the owner can also kick, ban and unban in the game.
- **World:** kept in the folder `worlds`, saved every 30 seconds, whenever somebody leaves, and at the end. The save before is kept as `.old` and steps in if the file is damaged.
- **Dropping out:** belongings and place are kept under the player's name and reach the server within a quarter of a second. If a computer dies, its player comes back under the same name, from any computer, to the same spot with the same things. If only the connection fails, the page waits and goes back in by itself.
- **Restarting and updating:** the server may be stopped, updated or crash while people are playing. Their pages wait, and as soon as it runs again at the same address they load the version it has by then and go back in, everybody with their own place and things. Nothing hurts them before they touch a key, the mouse or the screen. Loading the page again leads back in too, only *Leave* ends it. A page older than the server, wherever it came from, fetches the right one first.
- **Night** passes when at least half of the players are in bed, and so does a thunderstorm. The world rests while nobody is there.
- **Trust:** each player's computer moves its own player and looks after health and belongings, so somebody with a changed page can cheat. That goes for public servers too: play with strangers only where little is lost, and with friends behind a password or a link that is in no list. In the local network a name is all it takes to be somebody, and connections are only encrypted at the https address. On public servers they always are.
- **Firewall:** the server's computer has to let in TCP port 4270, and UDP port 4271 for the list of servers.

With 32 simulated players everybody got the full 20 reports a second, at 45 to 70 KB/s each (`node tools/crowd.ts`). So did 16 on a public server, all of them walking in different directions. It makes no difference if all 32 also talk at the same time. On a public server 8 of 16 can talk without a break and nobody notices; if all 16 do, voices come up to half a second late now and then.

What others do shows about a tenth of a second later in the local network. Over the internet, the time the line takes comes on top. On a poor line everything runs a little further behind instead of stopping all the time; the page works out by itself how much that takes.

## Speed

Measured with `tools/bench.mjs` in fourteen demanding places (meadow, forest, lake at dusk, a herd close up, settlers at home, the creatures of the night, a shoal of fish, the dragon, fast flight and so on):

| Graphics chip | Screen | Setting | Frames per second |
|---|---|---|---|
| Radeon RX 9070 XT, limiter off | 1920×1080 | High | 276 to 511 |
| | 3840×2160 | High | 182 to 322 |
| | 6144×3456 | High | 134 to 217 |
| | 6144×3456 | Ultra | 76 to 137 |
| Radeon graphics inside a Ryzen 9 9900X (two compute units) | 1920×1080 | Auto, settles on Low or Lowest | 45 to 60 (screen limit) |

These are averages. Without the limiter they show how much room there is above what a screen can display. On the integrated chip single frames can take 33 ms, a dip to 30, and longer for a moment when the setting changes. Above a certain size the scene is drawn smaller and scaled up over several frames, so 4K at High is drawn at 2565×1443.

The Auto setting starts from what the graphics chip can do. When the frame rate falls below 47 for more than a moment it lowers the internal resolution first and the quality tier second. The quality can also be fixed in the settings.

## How it works

TypeScript and [three.js](https://threejs.org) with a renderer of its own on top (`src/render`):

- **Grass, leaves and plants** are generated on the graphics card, blade by blade. They sway in gusts that travel over the land and part around creatures. What is out of the picture is not drawn, block by block close to the camera.
- **Blocks** use 72 materials with colour, normals, height and roughness. Near surfaces have real depth (parallax).
- **Light** comes from a physical sky, shadow maps in four cascades (the near ones only take in what can throw a shadow into the picture), bounced light baked per voxel in workers, ambient occlusion, light shafts and torch light that floods through the world. The blue of crystals is kept apart from it and colours whoever stands next to them.
- **Water** has waves, refraction, reflections, depth colour and caustics.
- **Clouds** are real volumes: blocky puffs with soft edges that drift with the wind, let the sun through and cast shadows on the land.
- **Weather:** the server only says how far the sky has closed and where a bolt comes down. Drops, flakes and splashes are worked out on the graphics card and drawn over the finished picture, where the smoothing over time cannot wipe them out. A map of all roofs around the camera keeps houses dry inside, and the same map tells which ground turns dark, gathers puddles or goes white (`src/game/weather.ts`, `src/render/weather.ts`).
- **Mirrors:** the world is drawn a second time from behind the glass, only what can be seen through its frame, with the same grass, fur, water and light (`src/render/mirrors.ts`). On a Radeon RX 9070 XT that takes 0.6 to 0.8 ms. Two at a time are live at High and Ultra, one below that, and from far away they show plain silver.
- **People** are put together from boxes like everything that lives here (`src/entity/clothes.ts`). Hair, beards, straw and fleece are the same strands as the animals' coats, and skirts and coats give way to the legs. A look is twelve small numbers, so it travels in one short message. Every errand and pose goes through one shared stance and clip layer (`src/entity/bodies/people.ts`, `src/entity/errands.ts`), so only the act index and seat height travel over the wire and each computer animates limbs, robes, sounds and props from that.
- **Furniture** is sawn, planed, turned, bent and upholstered in code (`src/world/joinery.ts`, `src/world/pieces`) and becomes part of the same mesh as the walls around it, with their light. Every piece looks at its neighbours, which is how two sofas become one. People, animals and the things on a shelf take their light from what windows, lamps and walls send to the spot where they are (`src/world/shade.ts`).
- **Pictures** were photographed in the game and painted over by a program, from the broad brush to the fine one, down to the ridges that the bristles leave (`tools/painter.mjs`).
- **Birds and insects** have wings drawn feather by feather, or with the markings of real butterflies. The server only announces what one is about to do, and every computer works out the same flight from that, so dozens of them cost next to no traffic.
- **Horses** choose their gait by their speed. A hoof stays on the spot where it came down until it is lifted again, and shoulder, knee and fetlock bend as that requires. Its sound and the dust come at the moment it lands (`src/entity/gait.ts`).
- **Wings and fireworks:** gliding follows the formulas of the original game, step by step (`src/game/physics.ts`). The way of a spark is settled as soon as it is lit, so the graphics card works out thousands of them by itself (`src/render/bursts.ts`).
- **Sharp in motion:** every picture is refined with the ones before it. Each limb, tool and loose block has a number in a buffer of its own that tells where it was one picture ago, so moving legs and coats stay as clear as the land around them (`src/render/movers.ts`).
- **Nothing stalls at first sight:** a weak graphics chip needs up to a tenth of a second to get ready for each new kind of thing, and the picture would stand still for the first butterfly, the first rope and the first drop of rain. So all of that happens behind the loading screen (`src/render/rehearsal.ts`), and a test notices when something is missing from the list.
- **Distance:** simplified terrain continues beyond the detailed chunks, up to 2.2 km on Ultra.
- **The Nether and the End** are far regions of the same grid of blocks (`src/world/realms.ts`). What is saved, lit, sent and simulated by place works there as it does at home, and a portal just moves somebody a long way (`src/game/gates.ts`). Each region brings its own air: haze, light and what drifts in it (`src/render/airs.ts`).
- **Sound and music** are calculated when the game starts. There are no recordings.

The game itself runs at a fixed 20 steps per second (`src/game`, `src/world`, `src/entity`), and world generation, meshing and fur run in workers. The server (`src/server`) runs the same code without the pictures. Keys, fingers and controllers all end up in the same few commands (`src/game/controls.ts`), and in windows a controller moves a frame that clicks like a mouse (`src/ui/finder.ts`), so nothing there needs a second version. Both sides grow the world from the seed, so only changes travel. What a player does shows at once and is confirmed or corrected by the server (`src/net`). Where the server's reports arrive evenly they are used as they come, elsewhere the page keeps some in reserve, as few as will do (`src/net/reserve.ts`).

### In a headset

On standalone Quest and low-end PCs in VR, the renderer lights grass blades at their vertices and interpolates the light along each blade. Ordinary terrain uses a smaller shader for clear weather, wet or snowy ground, or underwater views (`src/render/leanground.ts`). A second pass draws special surfaces such as lava, lamps and the block being mined. Devices with fewer than 19 varying vectors keep the full terrain shader.

Everything for headsets (`src/headset`) is only loaded where there is one. A chip like that of a Quest draws in tiles and pays dearly for every picture it has to put away and look up again. So the renderer that computers use, with its many passes over the whole screen, is of no use there. Instead, a program rewrites its shaders at the start: every surface lights itself at the moment it is drawn, with the same sky, sun, shadows and lamps, straight into the picture of the headset (`src/render/eyes.ts`). For computers nothing changes by that. The game chooses what is in view for both eyes at once.

Up close, fur used to cost a Quest more than anything else. A big graphics card soon finds out which layers of a coat nobody will see, but the chip of a headset works out every one of them, ten or more for a single point. So there the light is worked out only at the corners of the layers, what lies below a coat is drawn first and hides what is behind it, and layers that hardly ever show are left out (`src/render/leanfur.ts`). With four animals two to four metres away, a picture takes a Quest 3 36 ms instead of 53. Computers keep the whole coat, also those with a headset on a cable.

By default the game draws the eyes separately. To try multiview, add `multiview=1` to the game URL. On headsets with WebXR texture arrays and multisampled multiview, the game then submits the scene once. The graphics chip draws into two slices of the same texture with a different camera for each eye (`src/render/multiview.ts`). Both keep four samples per pixel. If the headset cannot do that, the game falls back to separate eyes. Multiview can save time on the processor and still lower the frame rate when the graphics chip is busy. For a comparison, use `multiview=0` and check the mode, resolution and late frames reported after leaving VR.

Browsers do not let a page show its windows in VR. The satchel, the menu and all the others are therefore copied onto a canvas as they stand on the page (`src/headset/print.ts`), only what has changed since the last time, and a hand that points at that picture moves a mouse over the real window (`src/headset/page.ts`). So every window there is works in VR as well, and nothing has to be built twice. What has to be there at once and all the time, such as the display on the wrist, the ring and the keyboard, paints itself.

As an app the page begins with `?app`, and there is nobody to press a button: it asks for the headset before it has loaded anything else. The first thing it shows is a small room of its own (`src/headset/lobby.ts`), there long before the first world is. It draws with the same renderer as the game, gives the page its beat while the world is being raised, shows how far that is, and hands the headset over in the middle of it all. `public/sw.js` keeps the files for when there is no network: the page itself is always asked for first, so nobody plays an old version while online.

### The public servers

They run on Cloudflare (`src/cloud`, `wrangler.jsonc`). Each one is a Durable Object: a single thread with 128 MB and a small database of its own, which runs the same world as a server in the local network. Land is therefore raised in small bits between two ticks, kept folded together (`src/world/fold.ts`), and at most 440 pieces of it are awake at a time. The clock there stands still while something is being done, and may fall behind by a second or two. So the ticks go by what the pages report, each of them exactly once in a twentieth of a second (`src/cloud/clockwork.ts`). Another object knows all servers, counts the hours and lets no more of them be awake than the limits allow. The page with the list (`src/site`) and the game lie next to each other on the same site.

Every 15 minutes the Worker checks up to 32 worlds due for archiving, including worlds created before archiving was enabled. It rechecks the last visit and active connections on each server. After a checksum-verified upload, a SQLite transaction replaces the block edits and simulation save with a pointer to the R2 object. Server settings, player name claims and bans stay in SQLite so an unauthorized join cannot trigger a restore. A successful restore schedules deletion of the R2 copy. If the archive is unavailable, the join fails and the next join retries. Deleting a server also removes its archive.

That page draws people with the same boxes, strands and cloth as the game, but has no world to put them in. That way it takes 170 KB to load, and only when somebody opens the choice of looks or has no picture of themselves yet. Behind them is a photograph of the game that moves along with the lens (`src/site/podium.ts`, `tools/stage.mjs`); only they and their shadow are really there.

| Command | |
|---|---|
| `npm run cloud` | the whole site on this computer, for trying things out |
| `npx wrangler r2 bucket create tussock-world-archives` | creates the private R2 Standard bucket once per account before the first deployment. Keep it private and do not set an expiration policy |
| `npm run deploy` | puts it online; needs `npx wrangler login` once. Whoever is playing goes back in by themselves. New files may take a minute until they are everywhere, and pages wait for them |
| `npx wrangler secret put KEEPER` | a key that opens every server: with `/s/name#owner=key` whoever looks after the site can rename or delete any of them |

### Voices

Voices travel over a second WebSocket, so that they and the reports of the game never wait for each other (`src/voicechat`, `src/server/earshot.ts`). 20 ms of speech at a time become a packet of about 80 bytes. The server passes it on the moment it arrives, to everybody within reach who has not muted the speaker. Packing and unpacking is done by Opus, compiled to WebAssembly (`native/voice`), so it sounds the same in every browser. It runs in a worker, and what comes before and after it in the browser's own audio threads, so a slow picture does not make a voice stutter.

A WebSocket loses nothing, but whatever is lost on the way holds up everything behind it. So voices are left out at both ends when a line cannot keep up, instead of coming later and later. At the ears each voice waits just as long as its line needs at the moment, between 40 and 240 ms. One that has fallen behind catches up by shorter pauses, and here and there by a single wave that is left out.

From the microphone to the ears it takes 74 ms on a perfect line, 107 between two people with middling wifi, and 237 between two on phones whose connection stalls every few seconds. The time that microphone and loudspeakers need themselves comes on top. Somebody who talks sends 50 messages a second, which costs about 0.14 cents an hour on Cloudflare.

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
| `npm run bench -- --q high --size 3840x2160 --vsync` | frame rates in demanding places, with `--weather rain` or `thunder` in bad weather, needs a running server and Chrome |
| `npm run bench:vr -- --quest` | what a picture costs in a headset at each step of the quality, and what there is to gain from animals, ground, grass and so on. Nobody has to wear it: a Quest with USB debugging, connected by cable, may be asleep. Without `--quest` it measures the same on this computer in Chrome, and with `--wired` what a headset on a cable gets. Needs no running server |
| `npm run shot -- out.png "play=creative&seed=7&time=0.4"` | a screenshot |
| `node tools/crowd.ts localhost:4270 32 30` | sends simulated players to a server and measures it; a public one is `example.com/s/name` |
| `node tools/crowd.ts localhost:4270 16 30 40 '' 5` | the same within 40 metres and with voice chat on, while five of them talk without a break |
| `node --expose-gc tools/solobench.ts 8 2400 200` | time and memory that a world with 8 players needs in a single thread, as on a public server |
| `npm run textures` | rebuilds the textures from their sources (Python, downloads scans) |
| `node tools/pictures.mjs 0 4 7` | paints some or all of the pictures for the walls anew, needs a running server and Chrome |
| `node tools/stage.mjs` | photographs the deck at the lake anew, on which people stand while they choose a look on the page with the public servers; needs the same |
| `node tools/headset.mjs` | plays with a headset that is only emulated, and tries every button; needs the same and `npm install --no-save iwer`. With `picture` it takes the picture of the section on headsets anew |
| `node tools/headset/build.mjs` | packs the app for the store of Meta into `.cache/tussock.apk`. Needs Java 17, the Android SDK and the key in `~/.config/tussock-store`: whoever loses that key can never update the app again |
| `bun tools/clips.ts <act>` | checks an animation clip (or comma-separated list) for misplaced hands, limbs passing through bodies or robes, floor penetration and jumps between rounds |
| `bun tools/day.ts [village]` | simulates a full day in one or more villages and checks every activity that occurs |
| `node tools/poses.mjs out.png …` | photographs creatures in a bright studio across pose parameters, needs a running server and Chrome |
| `node tools/watch.mjs out.png …` | follows villagers through errands in a real village and arranges the frames on a sheet, needs the same |

The sources of the launch film are in [film](film/README.md): the opening and the ending, the rig that films the game picture by picture, the cut and the sound.

The address takes parameters for jumping straight into a throwaway world: `?play=survival` or `creative`, `seed`, `time` (0 to 1), `weather` (`clear`, `rain` or `thunder`), `x`, `y`, `z`, `yaw`, `pitch`, `peaceful`, and `q=low|medium|high|ultra|auto`.

## Credits

- Photo-scanned textures from [Poly Haven](https://polyhaven.com) (CC0), combined with generated ones by `tools/build_textures.py`
- NeDO by Jingyu Zhou, Chenyang Zhou, Junjie Cao, Miles Macklin and Anka He Chen (Apache 2.0, see [native/NOTICE](native/NOTICE))
- Opus by Xiph.Org, Skype, Octasic and others, translated to Rust by DCNick3 as [unsafe-libopus](https://github.com/DCNick3/unsafe-libopus) (BSD, see [public/opus-license.txt](public/opus-license.txt))
- AgX tone curve by Troy Sobotka, polynomial fit by Benjamin Wrensch
- Sky model after Sébastien Hillaire (2020), ambient occlusion after Jorge Jimenez and others (2016)
