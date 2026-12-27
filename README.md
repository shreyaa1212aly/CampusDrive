# CampusDrive

### Multi-Tenant Cloud File Vault for Colleges

CampusDrive is a cloud-based file management platform designed for college clubs, societies, and departments. It provides a centralized workspace for organizing, storing, and sharing institutional documents.

## Overview

College clubs often rely on scattered messaging groups, personal drives, and individual accounts to manage important documents.

CampusDrive addresses this problem by providing dedicated digital vaults for each club or department, making document management and collaboration more organized.

## Key Features

- **Multi-Tenant Workspaces** — Dedicated vaults for individual clubs and departments.
- **File Management** — Upload, organize, download, and manage documents.
- **Member Invitations** — Join workspaces using invitation codes.
- **Role-Based Access** — Manage workspace membership and permissions.
- **Secure File Sharing** — Generate shareable links for documents.
- **Authentication** — Email-based registration and login.
- **Responsive Dashboard** — Access the platform across desktop and mobile devices.

## Tech Stack

| Technology | Purpose |
|---|---|
| React | Frontend |
| Vite | Frontend build tooling |
| Express.js | Backend API |
| Supabase | Authentication and database |
| PostgreSQL | Relational database |
| Supabase Storage | Cloud file storage |
| Playwright | End-to-end testing |

## Architecture

CampusDrive follows a three-layer architecture:

- **Frontend:** React-based user interface.
- **Backend:** Express.js API for application operations.
- **Cloud Infrastructure:** Supabase for authentication, database, and file storage.

## Getting Started

### Prerequisites

- Node.js
- npm
- Supabase project

### Installation

```bash
git clone https://github.com/YOUR_USERNAME/CampusDrive.git
cd CampusDrive
```

Install the dependencies for the frontend and backend using the instructions in the project documentation.

Configure the required environment variables before starting the application.

### Local Development

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:4000`

## Testing

The project includes automated testing for:

- Backend API operations
- Frontend components
- End-to-end user workflows
- Responsive layouts

## Future Improvements

- Advanced document search
- Real-time collaboration
- Storage analytics
- Document version history
- Enhanced administrative reporting

## Hackathon Project

Built for **Cloud Hackathon 2026 — Problem Statement 3**.

## Author

**Shreya Tiwari**

BTech Computer Science Engineering  
ABES Engineering College

---

Built with the vision of making college document management simpler, more organized, and accessible.
