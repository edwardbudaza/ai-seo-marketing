Test authentication on this app, using unique throwaway accounts.

1. Open /sign-up while signed out. It should show a "Create your account" heading,
   Name, Email and Password fields, a "Create account" button and a link to sign in.
2. Submit the empty form. It should stay on /sign-up and show inline messages asking for
   a name, a valid email address and a password of at least 8 characters.
3. Register with the name "Test Person", a unique email invented for this run
   (for example test-<current timestamp>@example.com) and the password "Sprite-Test-2026!".
   It should land on /dashboard, showing a "Dashboard" heading, the name "Test Person"
   and a "Sign out" button.
4. While signed in, open /sign-in. It should redirect to /dashboard.
5. Click "Sign out". It should land on /sign-in with a "Sign in" heading.
6. While signed out, open /dashboard. It should redirect to /sign-in.
7. Sign in with the same email and the wrong password "not-the-password-123". It should
   show an error and stay on /sign-in, with no dashboard content visible.
8. Sign in with the correct password. It should land on /dashboard showing "Test Person".
