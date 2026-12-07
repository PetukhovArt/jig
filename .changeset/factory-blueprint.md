---
"jig": minor
---

jig owns the factory blueprint format, `schema/blueprint.schema.json`, and ships its factory in it, `blueprints/factory.json`: states, the role and report field behind each move, human gates and events. `jig blueprint check [file]` validates a blueprint against the schema and the roles, and names each problem by its JSON path (#66).
