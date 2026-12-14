import { supabase } from './supabase'

const MAX_BYTES = 2 * 1024 * 1024

const extensions: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

export function checkProductImage(file: File) {
  if (!extensions[file.type]) throw new Error('Use a JPG, PNG, or WebP photo.')
  if (file.size > MAX_BYTES) throw new Error('Photo must be 2 MB or smaller.')
}

export async function uploadProductImage(productId: string, file: File) {
  checkProductImage(file)
  const ext = extensions[file.type]
  const path = `${productId}/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from('product-images').upload(path, file, {
    contentType: file.type,
  })
  if (error) throw error
  const { data } = supabase.storage.from('product-images').getPublicUrl(path)
  return data.publicUrl
}
