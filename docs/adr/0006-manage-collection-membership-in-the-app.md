# Manage Collection membership in the app

We will store Collection membership in Convex and let an Owner add an existing User by entering their complete verified Clerk email address. This avoids sending invitation emails or exposing a user directory, and keeps the Collection access model independent of Clerk Organizations and their roles and limits. Clerk remains responsible for identity, while the app resolves the email on the server and grants access using the stable Clerk User ID; the recipient must already have an account and receives access without an acceptance step.
