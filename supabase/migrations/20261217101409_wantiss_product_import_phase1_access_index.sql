-- Cover the composite tenant/request foreign key; no existing table changes.
create index import_access_request_business_idx on wantiss_import_private.access(business_id,request_id);
