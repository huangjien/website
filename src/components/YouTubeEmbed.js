/**
 * Responsive, privacy-friendly YouTube embed.
 *
 * Uses youtube-nocookie.com (no tracking cookies before playback) and a
 * 16:9 wrapper so the iframe scales with the article column. Loads lazily
 * so a page with several videos does not fetch them all at once.
 *
 * The wrapper is a "span" laid out as a block: markdown renders a link
 * inside a paragraph, where the HTML parser only allows phrasing content.
 *
 * @param {{ id: string, title?: string }} props
 * @returns {JSX.Element}
 */
export const YouTubeEmbed = ({ id, title }) => (
  <span className='my-4 block aspect-video w-full overflow-hidden rounded-lg'>
    <iframe
      src={`https://www.youtube-nocookie.com/embed/${id}`}
      title={title || `YouTube video ${id}`}
      loading='lazy'
      allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture'
      allowFullScreen
      className='h-full w-full'
    />
  </span>
);

export default YouTubeEmbed;
