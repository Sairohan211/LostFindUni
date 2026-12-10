-- Allow item owners to clean up their own item row or private-images object
-- if a multi-step client submission fails mid-way (e.g., item_secrets insert error).

create policy "Users can delete own items"
  on public.items for delete
  to authenticated
  using (auth.uid() = user_id);

create policy "Owners can delete own folder in private-images"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'private-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
