import type { Metadata } from 'next';
import { SledShell } from './SledShell';

export const metadata: Metadata = {
  title: '鹿ソリ 大滑走｜Spraと鹿。',
  description: 'クリスマス限定。鹿が引くソリで夜の雪道をかけぬけて、家々にプレゼントを投げ入れる。',
};

export default function Page() {
  return <SledShell />;
}
