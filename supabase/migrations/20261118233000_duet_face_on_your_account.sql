-- Your Duet's face, saved on your account, so teammates and your other devices see the face you
-- made. Until now it was kept only on the computer it was made on.
-- Empty: the starting face the app picks from your id. You change only your own (the rule
-- "Edit your own profile" already covers it), and everyone who sees your name sees your Duet's face.

alter table public.profiles
  add column duet_face jsonb
    check (
      duet_face is null or (
        jsonb_typeof(duet_face) = 'object'
        and duet_face - array['pigment', 'shape', 'eyes', 'mouth', 'seed'] = '{}'::jsonb
        and duet_face ->> 'pigment' in ('apricot', 'sky', 'rose', 'leaf', 'forest')
        and duet_face ->> 'shape' in ('pebble', 'note', 'round')
        and duet_face ->> 'eyes' in ('dots', 'happy', 'wide', 'wink')
        and duet_face ->> 'mouth' in ('smile', 'flat', 'none')
        and jsonb_typeof(duet_face -> 'seed') = 'number'
        and (duet_face ->> 'seed')::numeric between 1 and 40
      )
    );

comment on column public.profiles.duet_face is 'Their Duet''s face: pigment, shape, eyes, mouth and the seed of its painted edge. Empty: the starting face picked from their id.';
