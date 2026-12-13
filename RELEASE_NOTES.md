# v1.20.1

Every counter should take this update. It fixes a billing bug where a sale could land in another counter's cash.

## Billing (POS)

- A bill now always goes into **this counter's** shift. Before, a cashier who had left a shift open on another counter and then signed in here could have the sale, order advance or return booked into that other counter's cash.
- The same fix covers editing a sale and taking over a shift.

## Sign-in

- Setting a PIN and signing in on a counter now works first time for admins too; earlier the old session sometimes stayed signed in until the next sign-out.

## Lock screen

- When nobody is signed in, the counter shows the last user's day (their duty time) from attendance.

## Campaigns

- The audience count on a customer filter updates correctly when its rules change.
