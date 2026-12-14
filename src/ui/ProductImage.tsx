export function ProductImage({
  name,
  url,
  className,
  fit = 'cover',
}: {
  name: string
  url: string | null
  className: string
  fit?: 'cover' | 'contain'
}) {
  if (url) {
    return <img src={url} alt="" className={`${className} ${fit === 'contain' ? 'object-contain' : 'object-cover'}`} />
  }
  return (
    <span className={`${className} grid place-items-center bg-store/15 font-semibold text-store`}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  )
}
