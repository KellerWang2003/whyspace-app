-- Lavender takes the dark green's place, and a Duet's face has seven shapes (Keller, Nov 24): the two greens
-- looked the same side by side, and the shapes were nearly all circles. Forest stays only on primary actions.

-- Projects can be lavender. 'forest' stays in the list (a value can't leave an enum), and the app shows a
-- project saved as forest in lavender, so nothing has to be rewritten.
alter type public.mark_color add value if not exists 'lavender' before 'gray';

-- What a face can be: the new color and the new shapes. The old check goes first, so dark green Duets can
-- become lavender before the new one checks them.
alter table public.profiles drop constraint profiles_duet_face_check;

-- Duets that were dark green become lavender.
update public.profiles
  set duet_face = jsonb_set(duet_face, '{pigment}', '"lavender"')
  where duet_face ->> 'pigment' = 'forest';

alter table public.profiles add constraint profiles_duet_face_check
  check (
    duet_face is null or (
      jsonb_typeof(duet_face) = 'object'
      and duet_face - array['pigment', 'shape', 'eyes', 'mouth', 'seed'] = '{}'::jsonb
      and duet_face ->> 'pigment' in ('apricot', 'sky', 'rose', 'leaf', 'lavender')
      and duet_face ->> 'shape' in ('round', 'note', 'pebble', 'arch', 'triangle', 'drop', 'star')
      and duet_face ->> 'eyes' in ('dots', 'happy', 'wide', 'wink')
      and duet_face ->> 'mouth' in ('smile', 'flat', 'none')
      and jsonb_typeof(duet_face -> 'seed') = 'number'
      and (duet_face ->> 'seed')::numeric between 1 and 40
    )
  );
