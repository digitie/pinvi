'use client';

import { createContext } from 'react';

/** 일정 목록이 화면에 보이는가 — 가려진 동안에는 목록 안의 펼침이 뒤로 가기를 받지 않는다. */
export const ListShownContext = createContext(true);
