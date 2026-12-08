# Ship checklist

## Code status

- [x] P1–P6 committed in order
- [x] `npm run lint` passes with no warnings
- [x] `npm run build` passes
- [x] `npx --yes tsx scripts/check-engine.ts` passes
- [x] Production preview loads locally
- [x] MapLibre worker loads from the built asset
- [x] Overpass context reaches the ready state
- [x] OpenStreetMap and tile attribution is visible

## User-owned release steps

- [ ] Replace the provisional Y5 LUP polygon with the real `data.go.th` cut
- [ ] Finish transcribing the Y5 values and clauses from MR 2556
- [ ] Deploy `bangkok-feasibility/dist/` to a public static host
- [ ] Test the public URL in an incognito window
- [ ] Add the live URL and repository URL to the Google Doc
- [ ] Run `time_left` and submit the application before the hard stop

## Known expected warning

The production bundle is larger than 500 kB because MapLibre GL JS and Three.js are
bundled together. This is a performance optimization opportunity, not a correctness
failure for the assignment scope.
