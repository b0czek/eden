---
"@edenapp/sdk": patch
---

Settings asks for action confirmations in its own dialog instead of the browser's, and checks every `validation` rule of panel inputs and dialog fields before it runs an action, with translated messages next to the field. An action failure notice now belongs to its panel and closes when the operator opens another panel. Button and dialog nodes show each label once, and dialog nodes show their label and description. Settings reads a panel at most once at a time when changes arrive together.
