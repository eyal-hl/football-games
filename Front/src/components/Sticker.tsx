import css from './Sticker.module.css';

interface StickerProps {
  name: string;
  image: string;
  /** Plays the landing motion when it first appears. */
  landing?: boolean;
  size?: 'slot' | 'small';
}

/** A Player's portrait sticker: the photo with their name on a strip, slightly tilted on the page. */
const Sticker = ({ name, image, landing = false, size = 'slot' }: StickerProps) => (
  <figure className={`${css.sticker} ${css[size]} ${landing ? css.landing : ''}`}>
    <img src={image} alt="" className={css.photo} />
    <figcaption className={css.name}>{name}</figcaption>
  </figure>
);

export default Sticker;
