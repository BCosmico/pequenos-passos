# 016 · Same kinds of place in every municipality

P1 · Completed · v0.9.0 · 1 January 2027

## Resume here

The owner approved publishing v0.9.0 on 1 January 2027. The open gaps below are follow-ups; none blocks.

The owner asked for coherent data across parks, museums, libraries and similar places (1 January 2027). The places list grew from 551 to 734.

| | Lisboa | Cascais | Amadora | Oeiras |
| --- | --- | --- | --- | --- |
| Playgrounds | 233 | 142 | 25 | 19 |
| Parks and gardens | 115 | 49 | 9 | 31 |
| Libraries | 15 | 3 | 1 | 4 |
| Museums | 60 | 15 | 1 | 3 |
| Toy libraries | 0 | 4 | 0 | 1 |
| Animals and aquariums | 3 | 0 | 0 | 1 |

`tests/coverage.spec.mjs` records the empty cells, so a new gap fails the tests.

## Release note

GitHub Actions cannot reach dados.gov.pt (every council feed failed in each run checked on 1 January 2027, before this plan too), so the live site keeps the previous release's council rows. v0.9.0 therefore deployed without the new council feeds. v0.9.1 starts a new feed from the committed rows. Council data only changes when someone runs `npm run import` locally and a release carries a feed the live site does not have; existing feeds stay frozen until this is fixed.

## Sources

- Council open data first: Lisbon museums (CC0), Cascais cultural facilities (CC BY), Oeiras culture and leisure (CC BY). The importer refreshes them like the other feeds.
- OpenStreetMap (ODbL) only where no council layer exists: parks in Cascais, Oeiras and Amadora, the Amadora library and museum, and the Oceanário in Lisbon. Screening method and every verdict: [review](../workstreams/coverage/review.md). Rebuild with `node workstreams/coverage/build.mjs`.

## Open gaps

- OpenStreetMap rows were screened by name and tags only. Nobody visited them, and a pin is the middle of the object's bounding box.
- Lisbon libraries are still limited to the 15 with a confirmed family area. Other municipalities' libraries and all museums say children's activities are not confirmed.
- The Lisbon zoo and teaching farm moved from parks to animals and keep their IDs.
- The importer leaves out the closed Berardo museum, the music museum that moved to Mafra and the Cascais CACE centre (`GONE` in `scripts/import.mjs`). The Museu das Crianças stays: no source found says it is open or closed.
- Some museums are very small (a windmill, a tide gauge). The council lists them as museum rooms.
- Lisbon museum details come from the feed and may be out of date.
