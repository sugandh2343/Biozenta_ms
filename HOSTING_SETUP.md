# Hosting setup

Upload `hosting.env.example` to the private Node.js application directory containing `main.ts` and `package.json`. Copy it to `.env` there and fill in the administrator email and a password of at least 14 characters. Keep `.env` outside the public document root and out of Git.

For local verification with Node 24, run `node --env-file=.env --import tsx main.ts` from the application directory. The environment file is loaded explicitly by Node.

The administrator is created on the first startup with an empty database. Editing this file later does not reset an existing password.

The `dist` folder contains frontend assets only. The application also needs the backend source, SQL migrations, package dependencies and persistent database storage. The current backend uses root-relative application URLs and listens on localhost. Serving the complete app at `/biozentams/` requires application hosting and subpath integration work. The frontend build alone is not a complete deployment.
