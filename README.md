# Guild Burapa UI

An Angular web app for Burapa guild members to track flower seeds and see who has them. Guild admins can also manage league results, members, and accounts.

## 🚀 Features

- Pick and save the flower seeds in your personal inventory
- Search the guild inventory to see which members have a seed
- Record guild league scores and donations, and review standings and score history as an admin
- Sign in with a username and password or Google, and submit a membership request for approval
- Manage members, accounts, and sign-up approvals from the admin page
- Thai interface with a light and dark theme

## 🛠️ Built With

- Angular 22 and TypeScript
- RxJS and SCSS
- Firebase Authentication and Firebase Hosting
- Playwright for end-to-end tests

## 🏃‍♂️ Getting Started

Use Node.js 24.22.1 (see [`.nvmrc`](.nvmrc)) and npm.

1. Clone the repository and install dependencies.

   ```bash
   git clone https://github.com/NaphatTor/guild-burapa-UI.git
   cd guild-burapa-UI
   npm ci
   ```

2. Start the Firebase emulators and Spring Boot server by following [Guild Burapa API setup](https://github.com/NaphatTor/guild-burapa-API/blob/main/README.md).

3. Start Angular from the UI directory.

   ```bash
   npm start
   ```

4. Open [http://127.0.0.1:4201](http://127.0.0.1:4201). To try the app with a fresh emulator, run the following from the UI directory while the emulators and API are running. Use a synthetic account from the [local test fixtures](e2e/fixtures/seed.mjs) to sign in.

   ```bash
   node e2e/fixtures/seed.mjs
   ```

Run `npm test` for the UI test suites or `npm run build` for the production build. The [Playwright guide](e2e/README.md) covers browser tests. See the [development environment](src/environments/environment.ts) for the local API and Firebase Auth Emulator settings.

## 📁 Project Structure

```
guild-burapa-UI/
├── src/app/core/     # Authentication, API client, and app shell
├── src/app/modules/  # Flower inventory, league scores, and admin pages
├── src/app/shared/   # Reusable components and utilities
├── src/assets/       # Images, icons, and fonts
├── src/environments/ # Local and production configuration
├── tests/            # UI and integration tests
└── e2e/              # Playwright specs and local fixtures
```
