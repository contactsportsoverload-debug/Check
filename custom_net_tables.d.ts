// custom_net_tables.d.ts
declare interface CustomNetTableDeclarations {
  player_stats: {
    init: { mmr: number };
    [steamID: string]: { mmr: number } | undefined;
  };

  game_state: {
    score_table: { radiant?: number; dire?: number };
    [key: string]: { radiant?: number; dire?: number } | undefined;
  };
}
