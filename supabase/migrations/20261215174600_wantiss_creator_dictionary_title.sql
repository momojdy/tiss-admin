alter table public.wantiss_cms_content
  add constraint wantiss_creator_dictionary_title_contract check (
    content_key <> 'dictionary.creator_center' or status <> 'published'
    or coalesce(
      locale in ('en','fr','ht','es','zh-Hans')
      and jsonb_typeof(payload->'friend_works_title') = 'string'
      and char_length(btrim(payload->>'friend_works_title')) between 1 and 120
      and cardinality(string_to_array(payload->>'friend_works_title','{nickname}')) = 2
      and replace(payload->>'friend_works_title','{nickname}','') !~ '[{}]'
      and (locale <> 'ht' or ((payload->>'friend_works_title') ~* '\mkreyasyon\M'
        and (payload->>'friend_works_title') !~* '\mtravay\M')),
      false)
  );
