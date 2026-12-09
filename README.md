# Folio — Browser EPUB Reader

A 100% client-side (zero-backend) web application for reading `.epub` ebooks directly in your browser and discovering free public-domain EPUBs.

## Features

- **Local EPUB Import**: Load `.epub` files via the file picker or by dragging and dropping anywhere in the app.
- **Persistent Browser Library**: Stores books, extracted covers, metadata, and reading progress locally in IndexedDB.
- **Full EPUB Reader**: Supports paginated and scrolled reading modes, Light / Sepia / Dark themes, adjustable font size and font family, interactive table of contents, and keyboard arrow navigation.
- **Free Public-Domain Catalog**: Federated parallel search across **Internet Archive**, **Open Library**, **Wikisource** (WS-Export), and **Project Gutenberg** (Gutendex) by title, author, source, and language.

## Architecture Note (Zero-Backend CORS Flow)

All four catalog APIs (`archive.org`, `openlibrary.org`, `*.wikisource.org`, and `gutendex.com`) expose open CORS headers for JSON search requests directly from the browser. By resolving direct EPUB download links (`archive.org/download/...`, `ws-export.wmcloud.org`, and `gutenberg.org`) and letting the user drag-and-drop or load the downloaded `.epub` file locally, the app runs 100% statically with zero backend server.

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
