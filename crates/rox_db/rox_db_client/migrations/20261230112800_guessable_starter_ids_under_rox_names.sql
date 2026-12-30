-- Starter documents were renamed, and once translated, while their ids still
-- came from the owner's user id and the document's name, so the names this
-- function compares with have to include the later ones too. Everything else is as in
-- 20261210141746: only version-5 ids are hashed, and the namespace and the
-- names are the ones the old derivation used and must never change.
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.document_id_is_guessable(document_id text, owner text)
RETURNS boolean
LANGUAGE sql STABLE PARALLEL SAFE
AS $$
    SELECT CASE
        WHEN substr(document_id, 15, 1) <> '5' THEN false
        ELSE document_id IN (
            SELECT encode(
                set_byte(
                    set_byte(substring(hash FROM 1 FOR 16), 6, (get_byte(hash, 6) & 15) | 80),
                    8,
                    (get_byte(hash, 8) & 63) | 128
                ),
                'hex'
            )::uuid::text
            FROM unnest(ARRAY[
                'Macro how to guide',
                'Intro to tasks',
                'Advanced task features',
                'How we use tasks at Macro',
                'Rox how to guide',
                'How we use tasks at Rox',
                'Как устроен Rox',
                'Введение в задачи',
                'Дополнительные возможности задач',
                'Как мы пользуемся задачами в Rox'
            ]) AS starter(name)
            CROSS JOIN LATERAL digest(
                decode('3d1c5f869e4b45d2a7c86b0e2f9a1d47', 'hex')
                    || convert_to(owner || ':' || starter.name, 'UTF8'),
                'sha1'
            ) AS hash
        )
    END
$$;
