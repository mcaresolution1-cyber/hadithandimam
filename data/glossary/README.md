# Glossary

`terms.csv`: religious terms with preferred Urdu and English renderings. The relevant entries are
passed into every machine-translation prompt, and each machine translation stores the glossary
version (a hash of the terms) it was made with.

Columns: `term_ar,preferred_ur,preferred_en,notes`.

**Status: starter list, not yet reviewed.** The entries are common renderings of honorifics and
fiqh terms written for development; every row says "needs scholar review". A reviewer should
correct and extend it (Admin → Glossary edits the database copy; `pnpm glossary:import` loads this
file, matching on `term_ar`, without deleting terms added in the admin).
