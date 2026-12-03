# Extra knowledge-base documents

Drop `.txt` files here to add them to the RAG knowledge base. They are picked
up the next time the backend starts (`npm start`). This README is ignored
because only `.txt` files are loaded.

Folders loaded are set by `DATA_DIRS` in `.env`
(default: `cpp_docs_jasmine,cpp_docs,cpp_docs_extra`). Add another folder name
there to include a teammate's docs.

## File format

The first lines are headers; everything after them is the document body.

```
SOURCE: https://www.cpp.edu/page-the-text-came-from.shtml
RULES: RULE_ID_ONE, RULE_ID_TWO
TITLE: Human-readable title (optional, defaults to the file name)
OFFICE: Registrar (optional, see the list below)

Paste the page text here...
```

- `SOURCE` is required. Files without one, or with under 100 characters of
  text, are skipped and logged as "Review required".
- A page whose `SOURCE` URL is already loaded from another folder is skipped
  as a duplicate (first folder in `DATA_DIRS` wins).
- `OFFICE` ties the document to a triage office. If omitted, the office is
  inferred from `RULES` using the mapping in `routing.js`.

## Offices that have no documents yet

These triage offices currently have nothing in the knowledge base, so the
assistant can route to them but can't answer policy questions about them:

- Counseling & Psychological Services
- Dean of Students
- Career Center
- Disability Resources
- IT Help Desk

Copy the text of the relevant official cpp.edu pages into a `.txt` file per
page, with the headers above.
