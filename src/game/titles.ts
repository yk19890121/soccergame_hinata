export interface TitleAward {
  title: string;
  comment: string;
  stars: number;
  badgeEmoji: string;
  accentColor: string;
}

/**
 * Computes the earned Japanese (hiragana/katakana only) title based on
 * goals scored out of 10 challenges.
 */
export function getTitleForScore(goals: number): TitleAward {
  if (goals >= 10) {
    return {
      title: 'でんせつの ドリブル マスター',
      comment: 'かんぺき！ 10かい ぜんぶ ゴール！ きみは さいきょうの ドリブラーだ！',
      stars: 5,
      badgeEmoji: '👑',
      accentColor: '#f59e0b',
    };
  }
  if (goals === 9) {
    return {
      title: 'スーパー ドリブラー',
      comment: 'すごい！ あと 1かいで かんぺき！ てきの うごきが よく みえてるよ！',
      stars: 5,
      badgeEmoji: '🏆',
      accentColor: '#eab308',
    };
  }
  if (goals >= 7) {
    return {
      title: 'ドリブル エース',
      comment: 'てきを かわす コースえらびが とっても じょうずだね！',
      stars: 4,
      badgeEmoji: '🌟',
      accentColor: '#3b82f6',
    };
  }
  if (goals >= 5) {
    return {
      title: 'ドリブル ファイター',
      comment: 'はんぶん いじょう ゴール！ いい コースを みつけられたね！',
      stars: 3,
      badgeEmoji: '🔥',
      accentColor: '#10b981',
    };
  }
  if (goals >= 3) {
    return {
      title: 'ドリブル ルーキー',
      comment: 'だんだん うまくなってるよ！ ひろい スペースを めざそう！',
      stars: 2,
      badgeEmoji: '⚽',
      accentColor: '#0ea5e9',
    };
  }
  if (goals >= 1) {
    return {
      title: 'ドリブル たまご',
      comment: 'ゴール できたね！ てきの いない ほうへ ボールを はこんでみよう！',
      stars: 1,
      badgeEmoji: '🐣',
      accentColor: '#84cc16',
    };
  }
  return {
    title: 'みならい キッカー',
    comment: 'つぎは きっと ゴール できるよ！ スピードを おそくして れんしゅうしてみよう！',
    stars: 1,
    badgeEmoji: '💪',
    accentColor: '#f97316',
  };
}
