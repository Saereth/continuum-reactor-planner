# Continuum Reactor Planner

A planner and simulator for NuclearCraft fission reactors, set up for the FTB Continuum 2 modpack. Build a reactor layer by layer, pick a fuel, and see its heat, cooling, power or steam, fuel use, irradiation and time to meltdown, all worked out with the same rules and maths as the reactor controller in the game.

## What it does

- Any interior size from 1 to 24 blocks per side (3 to 26 with the casing), edited one layer at a time, all layers at once, or in a rotatable 3D view with a layer cutaway.
- Drag blocks from the palette onto any layer, or select one and click-drag to paint. Right-drag or Shift-drag erases, Alt-click picks a block. Layer tools fill, clear, copy, paste and copy a layer to every layer. Undo and redo cover every edit.
- Every block is checked against its real placement rule. Broken heat sinks, idle moderators and irradiation chambers with no line are outlined in red, and hovering a block says why.
- Results: heat, cooling and net heat, efficiency (the heat multiplier), FE/t, steam and the NuclearCraft Steam Turbine power it makes, how long each fuel item lasts, fuel per hour, irradiation lines and flux, active coolant demand, a bill of materials, and a heat and output chart over time.
- Stability: time to meltdown from a cold start, the peak power and total energy before it, and how long the reactor survives if its active coolant runs out.
- Two block sets. **FTB Continuum 2** uses the blocks the pack actually ships: Modern Industrialization Graphite and Beryllium blocks as moderators, MI Molten Redstone for active redstone sinks, and MI steam. **NuclearCraft (default)** uses NuclearCraft's own blocks and fluids. Switching converts the design.
- A stable preset for every one of the 109 fuels, an auto-designer that searches for the highest stable output at any size with the blocks you allow, and an option to keep your own blocks and fill only the gaps.
- Save designs in the browser, download and open them as files, share them as a link that holds the whole design, and export them as an in-game Fission Reactor Plan.

## In-game plans

NuclearCraft 1.3.14 has a Reactor Designer and a Reactor Builder in the game. The **In-game plan** button writes a `/give` command for a Fission Reactor Plan holding the design. Run it from a command block (chat is limited to 256 characters), load the plan into a Reactor Builder with the blocks in a chest beside it, and it builds the reactor with its casing and controller.

It also reads plans back: hold a filled plan, run `/data get entity @s SelectedItem`, and paste the output into the import box.

## How the numbers are worked out

The simulator copies NuclearCraft's server-side code, not its in-game Designer screen, because the two disagree in places and the server code is what a built reactor does:

- Fuel cells link to each other directly or through up to four moderators in a straight line. Each cell adds `(links+1)(links+2)/2` to the heat multiplier and `links+1` to the power multiplier, and each adjacent moderator adds a heat and power bonus scaled by those links.
- Heat sinks are validated once each, in the order NuclearCraft's own `ValidationScheduler` produces. The extractor runs that class from the mod jar to get the order, because it comes from Java hash map iteration. A heat sink only counts a neighboring heat sink that has already passed, and only counts moderators that touch a fuel cell. Active sinks count as their passive type for neighbors.
- Heat per tick, the heat multiplier curve, the collected heat bonus, energy, boiling, fuel depletion, the reactivity ramp and meltdown follow `FissionReactorLogic` tick for tick, including Java's integer truncation of FE/t.
- Heat capacity uses the outer size of the reactor, casing included, as the game does. The in-game Designer uses the interior size, so its meltdown time reads a little lower than a built reactor's.
- Active heat sinks only cool while their tank holds their full amount for the tick. The planner assumes they are kept supplied and reports the outage case separately.

## Running it

Needs Node 20 or later.

```
npm install
npm run dev       # local dev server
npm test          # simulator and file format tests
npm run build     # static site in dist/
```

`dist/` is a static site with relative paths, so it can be hosted anywhere (GitHub Pages, an S3 bucket, any web server) or opened from a local server.

## Refreshing the data

All game data is in `src/data/gameData.json` and the textures in `public/textures/`. Both are written by the extractor from the installed pack, so a NuclearCraft update or a pack change means running it again, not editing tables:

```
npm run extract    # reads the pack in the path set in package.json
npm run presets    # regenerates the stable preset for every fuel (several minutes)
```

The extractor needs Python 3 and Java, and finds Vineflower in the Gradle cache (or pass `--vineflower`). It reads:

- heat sink cooling values and placement rules from NuclearCraft's `FissionReactor` class, and the validation order from its `ValidationScheduler`;
- active coolant cooling from the `ActiveCoolant` enum;
- fuel recipes, boiling recipes and the steam turbine recipe from the jar, with the pack's datapack overrides applied on top;
- the moderator, reactor interior and casing tags, jar plus pack;
- the reactor settings from `config/nuclearcraft/multiblocks.toml` and `common.toml`;
- names from the NuclearCraft and Modern Industrialization lang files, and which items the pack hides, from `continuum2_era_dump.tsv`.

`npm run presets` takes optional settings: `PRESET_SIZE=7 npm run presets` for a larger reactor, `PRESET_SEEDS=5` for more attempts per fuel, and a fuel id fragment as an argument to redo only some fuels.

## Known limits

- Only the solid-fuel fission reactor is covered. The molten salt reactor is a separate multiblock.
- Helium boiling: in FTB Continuum 2 the boiling recipe takes Modern Industrialization Helium, but the controller's coolant tank only accepts NuclearCraft Helium, so helium boiling cannot run in the pack at the moment. The planner flags it.
- Moderation below 100% is set through a computer (ComputerCraft or OpenComputers) on the reactor.

## Credits

Block and item textures are from NuclearCraft (igentuman, MIT license) and Modern Industrialization (AztechMC, MIT license).
