# Jama: Project Specifications

A modern, high-performance web application for browsing photos and videos stored on network-attached storage (NAS). Built with a full-stack TypeScript architecture and optimized for deployment on Docker.

---

## 1. Project Overview
- **Primary Goal**: Provide a fast, responsive, and elegant UI to browse multi-terabyte media libraries located on network filesystems (SMB/NFS).
- **Core Language**: TypeScript (End-to-End).
- **Target Platform**: Docker.

---

## 2. Technical Stack

### Backend (The "Bridge")
- **Runtime**: **Bun** (Selected for native TS support and superior I/O performance).
- **Framework**: **Hono** (Ultra-lightweight, sub-millisecond routing).
- **Database**: **SQLite** (Local metadata cache to prevent slow network drive re-scans).
- **Processing**: 
  - **Sharp**: High-speed image resizing and thumbnail generation.
  - **FFmpeg**: Video metadata extraction and frame grabbing.

### Frontend (The "Gallery")
- **Framework**: **Next.js 15+** (App Router & React Server Components).
- **Styling**: **Tailwind CSS** (Responsive Masonry/Grid layouts).
- **Components**:
  - **TanStack Query**: Infinite scroll and efficient data caching.
  - **Yet Another React Lightbox**: High-performance media viewing.
  - **Vidstack**: Modern, accessible video player with range-request support.

---

## 3. Core Requirements & Features

### A. Media Management
- **Network Drive Integration**: Ability to read from mounted paths (e.g., `/app/media`).
- **Background Indexer**: A worker script that crawls the filesystem and updates the SQLite database with file paths, dates, and EXIF data.
- **Smart Thumbnails**: On-the-fly generation of small previews stored on local SSD storage (not on the slow network drive).

### B. User Experience
- **Infinite Scrolling**: Smooth navigation through thousands of assets without page reloads.
- **Media Lightbox**: Full-screen view for photos and videos with keyboard navigation.
- **Video Streaming**: Support for "seeking" in videos via HTTP Byte Range requests.
- **Responsive Design**: Mobile-first approach for viewing on phones, tablets, and desktops.

### C. Deployment (Proxmox/Docker)
- **Containerization**: Single-image deployment via `docker-compose`.
- **Resource Management**: 
  - Mount volumes for `media` (read-only), `data` (database), and `cache` (thumbnails).
  - Optimized Alpine-based image including `ffmpeg` and `libvips`.

---

## 4. Implementation Roadmap

1.  **Stage 1: Infrastructure**
    - Set up Docker Compose with persistent volumes for Proxmox.
    - Configure Bun + Hono boilerplate.
2.  **Stage 2: Indexer & API**
    - Build the recursive filesystem scanner.
    - Implement SQLite schema for media metadata.
    - Create the thumbnail generation endpoint using Sharp.
3.  **Stage 3: Frontend**
    - Build the Masonry grid UI.
    - Integrate the Lightbox and Video players.
