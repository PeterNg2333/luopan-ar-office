import {
  Activity,
  Coins,
  Crown,
  Droplets,
  Feather,
  Flame,
  Heart,
  Hexagon,
  Mountain,
  Swords,
  Trees,
  TriangleAlert,
  Zap,
  type LucideProps
} from 'lucide-react';
import type { ElementType } from '../engine/fengshui';

export function ElementIcon({
  element,
  size = 14,
  className = ''
}: {
  element: ElementType;
  size?: number;
  className?: string;
}) {
  const props: LucideProps = { size, strokeWidth: 1.8, className };
  switch (element) {
    case 'fire':
      return <Flame {...props} />;
    case 'water':
      return <Droplets {...props} />;
    case 'wood':
      return <Trees {...props} />;
    case 'metal':
      return <Hexagon {...props} />;
    case 'earth':
      return <Mountain {...props} />;
  }
}

export function StarIcon({
  num,
  size = 14,
  className = ''
}: {
  num: number;
  size?: number;
  className?: string;
}) {
  const props: LucideProps = { size, strokeWidth: 1.8, className };
  switch (num) {
    case 1:
      return <Heart {...props} />;
    case 2:
      return <Activity {...props} />;
    case 3:
      return <Zap {...props} />;
    case 4:
      return <Feather {...props} />;
    case 5:
      return <TriangleAlert {...props} />;
    case 6:
      return <Crown {...props} />;
    case 7:
      return <Swords {...props} />;
    case 8:
      return <Coins {...props} />;
    case 9:
    default:
      return <Flame {...props} />;
  }
}
