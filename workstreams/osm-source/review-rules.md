# Review rules for OpenStreetMap leads

Plan 014. They extend the Amadora method in [review.md](../amadora/osm/review.md). One verdict per lead: **accept**, **hold** (could be right, evidence missing), **reject** (wrong, private or duplicate) or **published** (already an Amadora row).

1. **Live.** The object exists today, is inside the municipality and is not tagged as ruined, disused, abandoned or under construction.
2. **Access.** Accept only with one of these, and nothing that contradicts it:
   - `access=yes`, `permissive` or `public` on the playground or its park.
   - It lies inside a named `leisure=park`, or a named garden with a public operator.
   - It is a named standalone playground with a council or parish operator, or public opening hours.

   Otherwise hold. Reject `private`, `restricted`, `customers`, school or kindergarten grounds, hospital, residents-only and paid or commercial venues.
3. **Name.** The playground's own specific name, or the name of the park around it. Copy it unchanged. A generic name such as "Parque Infantil" is not a name. Only an obvious typing slip (a missing space) may be corrected, and the change is recorded.
4. **One row per destination.** Several playgrounds in one park make one row, pinned on the largest (ties: lowest OSM id). If a published council playground already stands for that park, the lead is a duplicate even when it is over 50 m away. Parks mapped separately under different names, such as Parque dos Poetas Fase I and Fase II, count as separate destinations. In a very large park, a clearly separate playground is held, not called a duplicate.
5. **Parks the council already lists.** A council row of kind "park" does not cover the playground inside it. The playground can be added, and the pair is recorded as `distinct`.
6. **Origin.** OSM objects sourced from a restricted council website are held. Objects sourced from the Lisbon open data are not independent: if the council feed no longer lists the place, hold it.
7. **Unknown stays unknown.** No guessed ages, equipment, hours or access. Ages need both `min_age` and `max_age` on the same object.
8. **Other sources.** Aerial photos (DGT 2025, CC BY) can contradict a lead, never prove it alone. Council websites are not evidence, and no text is copied from any website.
