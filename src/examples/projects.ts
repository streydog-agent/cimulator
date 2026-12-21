import { examples } from './examples'

export type Files = Record<string, string>
export type Project = keyof typeof examples | 'Headers'

const headers: Files = {
  'main.c': `#include "score.h"
#include <stdio.h>

int main(void) {
    add_points(BONUS);
    printf("Score: %d\\n", score);
    return score;
}
`,
  'score.h': `#ifndef SCORE_H
#define SCORE_H

#define BONUS 2
// Declarations share a name and a signature.
extern int score;
void add_points(int points);

#endif
`,
  'score.c': `#include "score.h"

// The definition allocates storage once.
int score = 40;

void add_points(int points) {
    score += points;
}
`,
}

export const projects = {
  ...Object.fromEntries(Object.entries(examples).map(([name, source]) => [name, { 'main.c': source }])),
  Headers: headers,
} as Record<Project, Files>
