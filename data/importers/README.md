# Importers

One file per source (milestone 2): `thaqalayn.ts`, `tanzil.ts`, `fawaz-quran.ts`,
`bookscollection.ts`, `openiti.ts`, `camel-dict.ts`.

Each importer downloads its source once into `data/raw/<source>/` with a SHA-256 checksum,
then upserts into Postgres by stable external IDs, so running it twice changes nothing.
The live site never calls these sources.
