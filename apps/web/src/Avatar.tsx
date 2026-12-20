import type { CharacterCard } from '@dsim/shared';

/** 圓形頭像：有圖用圖，沒有就用角色的顏色與表情符號。 */
export function Avatar({ card, size = 40 }: { card: Pick<CharacterCard, 'avatar' | 'color' | 'emoji' | 'name'>; size?: number }) {
  const style = { width: size, height: size, fontSize: size * 0.5, ['--accent' as string]: card.color };
  if (card.avatar) return <img className="avatar" style={style} src={card.avatar} alt={card.name} />;
  return (
    <span className="avatar" style={style} aria-label={card.name}>
      {card.emoji}
    </span>
  );
}
