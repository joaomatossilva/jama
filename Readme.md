# Jama

Jama (Just another media application) is a high-performance web gallery for browsing large photo and video libraries stored on a NAS or other mounted media path.  
The project goal is a responsive, Docker-friendly media browser with smooth navigation, thumbnailing, and support for large collections.

## Tech Stack

- **Frontend/App runtime**: Next.js 16 (React 19, TypeScript)
- **Image processing**: `sharp`
- **Styling**: Tailwind CSS
- **Testing**: Vitest
- **Containerization**: Docker + Docker Compose

## Local Development

### Prerequisites

- Node.js 22+
- npm
- Access to a local or mounted media folder

### Setup

1. Install dependencies:

   ```bash
   npm ci
   ```

2. Create your local environment file:

   ```bash
   cp .env.example .env
   ```

   On Windows (PowerShell):

   ```powershell
   Copy-Item .env.example .env
   ```

3. Edit `.env` and set `MEDIA_ROOT` to an absolute path for your media library.

### Run

```bash
npm run dev
```

App will be available at `http://localhost:3000`.

## Docker

`docker-compose.yml` expects a media directory from the host mounted read-only at `/media` in the container.

### Required environment variable

- `MEDIA_ROOT_HOST`: absolute host path to your media folder (required)
- `DATA_ROOT_HOST`: host path for app data (optional, defaults to `./data`)

### Run with Docker Compose

1. Set environment variables (example):

   ```powershell
   $env:MEDIA_ROOT_HOST="D:\Media"
   $env:DATA_ROOT_HOST="D:\JMS\Repository\jama\data"
   ```

2. Build and start:

   ```bash
   docker compose up --build -d
   ```

3. Open `http://localhost:3000`.

### Stop

```bash
docker compose down
```
