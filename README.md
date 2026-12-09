# Folio — Browser EPUB Reader

A 100% client-side (zero-backend) web application for reading `.epub` ebooks directly in your browser and discovering free public-domain EPUBs.

## Features

- **Local EPUB Import**: Load `.epub` files via the file picker or by dragging and dropping anywhere in the app.
- **Persistent Browser Library**: Stores books, extracted covers, metadata, and reading progress locally in IndexedDB.
- **Full EPUB Reader**: Supports paginated and scrolled reading modes, Light / Sepia / Dark themes, adjustable font size and font family, interactive table of contents, and keyboard arrow navigation.
- **Free Public-Domain Catalog**: Searches the Internet Archive public-domain catalog by title, author, and language, resolving direct EPUB downloads without needing a backend proxy.

## Architecture Note (Zero-Backend CORS Flow)

`archive.org/advancedsearch.php` and `archive.org/metadata/{id}/files` expose open CORS headers (`Access-Control-Allow-Origin: *`), allowing direct browser catalog search and `.epub` file resolution. By triggering a direct browser download for the `.epub` file and letting the user drag-and-drop or load the downloaded file locally, the app operates completely statically with no backend server.

## Tech Stack

- **Vite + React 19 + TypeScript**
- **`epubjs` + `jszip`** for client-side EPUB parsing and rendering
- **`idb`** for typed IndexedDB persistence
- **`lucide-react`** for UI icons
- **Vitest + `fake-indexeddb` + `jsdom`** for automated tests

## Commands

```bash
npm install
npm run dev
npm run test
npm run typecheck
npm run build
```
