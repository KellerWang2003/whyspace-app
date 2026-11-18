-- Live chat (Keller, Nov 18).
-- A teammate's message used to show only when the app loaded again: on opening a chat or coming
-- back to the window. Now Realtime sends it to the people in the chat the moment it's saved, and
-- the same for a message's new words, a deleted message and a group's new name.
-- * Who hears a change follows the access rules for reading it. For each new or changed row,
--   Realtime checks the row against the policies of everyone listening, so a message reaches only
--   the people in its chat, and a note only its author sees reaches only its author.
-- * A deleted row is the one change Realtime can't check, since the row is gone. Everyone listening
--   hears that a row was deleted, with its primary key and nothing else. That's why only these two
--   tables are on: the id of a message or a chat says nothing on its own. Tables whose key pairs
--   two things (chat_members, chat_threads, chat_message_decisions) stay off, so nobody hears who
--   left which chat. What changes there still shows the next time the app loads.

alter publication supabase_realtime add table public.chat_messages, public.chats;
