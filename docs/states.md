# States

Every screen handles loading, empty and error, and this file says what each one shows. Words in quotes are the exact copy. Where the prototype (`../whyspace-wireframe`) already has a state, its words win. Add a screen's row here before you build it.

## Everywhere

| State                | What shows                                                                                                                            |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Opening              | Only the background, until the saved session loads, so sign-in never flashes.                                                         |
| Not set up           | "Whyspace can’t connect yet" and what's missing from `.env.local`.                                                                    |
| Offline              | Where the action failed: "Can’t reach Whyspace. Check your internet connection." The prototype's "Lost connection" strip comes later. |
| No access            | "No access" and a way back, for a link to a project you're not in. Nothing from inside the project shows.                             |
| Something went wrong | "Something went wrong" and a way back.                                                                                                |
| Gone                 | "This decision isn’t here anymore", for a link to something deleted. Same look as Something went wrong.                               |

## Screens

| Screen                 | Loading                                                      | Empty                                                                                                                                                     | Error                                                                                                                        |
| ---------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Sign in                | The button reads "Signing in…" and can't be pressed again.   | "Enter your email and password."                                                                                                                          | "That email and password don’t match."                                                                                       |
| Join                   | "Checking…", then "Joining…" on the button.                  | "Enter your invite code." Then "Add your name."                                                                                                           | "This invite code doesn’t work. It may be used or expired." A short password: "Use at least 8 characters for your password." |
| Home                   | The sheet stays blank.                                       | No profile: "Your account isn’t on a team yet". No project: "You’re not in a project yet".                                                                | "Whyspace couldn’t load your projects" and the reason.                                                                       |
| Project                | "Loading decisions…"                                         | "No decisions yet", with its icon, as in the prototype.                                                                                                   | The reason, in an alert above the list.                                                                                      |
| Log a decision         | "Logging…" on the button.                                    | No title: "Add what the team decided." ("Add the question." for an open question.) A decision with no why: "Add why. It is the part people forget first." | The reason, under the form. Files that didn't upload are named in the notice.                                                |
| Invite someone         | "Creating…" on the button.                                   | "Enter their email."                                                                                                                                      | The reason from the database.                                                                                                |
| A decision and its why | Files load after the rest; the other blocks show right away. | No why: "No reason yet." An open question: "Not decided yet." A block with nothing in it (sources, clashes, history, files) is left out.                  | Gone: "This decision isn’t here anymore". Files that won't load: the reason, in the Files block.                             |
