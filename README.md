# Bunnyburrow

A cozy 3D open-world browser game. Play a customizable bunny exploring a countryside valley of five regions: Cloverfield Village, Buttercup Meadows, Whispering Woods, Blossom Orchard and Starlight Ridge. Gather carrots and clovers, take on quests and 12 Village Builder projects (from a playground to a clock tower, windmill, bandstand, greenhouse, pond gazebo and treehouse, each with a perk), tend a garden, dress up your bunny, and play the Bunny Brigade runner mini-game.

Built with React, Three.js, Vite and Tailwind.

## Your Underground Burrow

Walk through the round green door of your Home Burrow to enter a five-level home you design and decorate.

- **Rooms.** The Entry Nook and Living Room are open from the start. Digby the Mole (Oliver's cousin) digs out the rest for carrots (300 to 2,000): Kitchen & Pantry and Bedroom, then Library, Craft Room and Bath, then the Mushroom Grotto with its spring, then the Crystal Cavern and a secret treasure room. The **Map** shows a cross-section of the whole burrow; tap a room to jump there.
- **Decorate.** A top-down grid view. Tap storage items to place them, drag to move, rotate, put away, and undo or redo. Rugs go under furniture and small items sit on tables and shelves. Wallpaper and flooring change in one tap. **Done** saves.
- **Use your furniture.** Sit on chairs, sleep in a bed (which switches between day and night), switch lamps on and off, play the gramophone (three tunes) and take a bubble bath.
- **Burrow & Bough.** Maple the Hedgehog's shop, north-east of the square. The whole catalog is always in stock: 173 pieces across 17 themed sets, 19 wallpapers and 17 floors, browsable by room (Living Room, Bedroom, Kitchen, Bath, Nursery, Study & Hobbies, Garden & Grotto, Lighting, Rugs, Little Decor, Rare Crystal). Each day brings 12 deals at 30% off and a Special, plus a Featured Set of the Week. Rare Crystal pieces cost golden carrots. Reorder lists everything you've ever owned.
- **Other furniture sources.** Villagers mail gifts to your burrow, and you get pieces for rescuing 3, 6, 12 and 24 baby bunnies, for finishing quests, for beating Bunny Brigade bosses, and for completing burrow goals.
- **Burrow Review.** The Bunnyburrow Home Society visits overnight and grades your home A to F. Complete sets, variety, lighting and matching rooms score well. A B grade sends a rare piece; an A earns a gold door plaque and new wallpaper and flooring.
- **Visitors.** Hazel, Poppy, Oliver and the babies you've rescued drop by, sit on your furniture and comment on it.

Burrow saves live inside your existing save, so older saves load as before. `npm test` runs the burrow rule tests (placement, shop rotation, reviews, mail, decorate edits, undo/redo, save round-trip).

## Run it

```
npm install --legacy-peer-deps
npm run dev      # local dev server on port 3000
npm run build    # static build in dist/
```

Progress saves in the browser. Online accounts, cloud saves and the shared scoreboard are not connected yet.
