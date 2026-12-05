/*
 * app.h - Flood early-warning node (STM32 side)
 *
 * Drop app.h into Core/Inc and app.c into Core/Src of a STM32CubeIDE project
 * generated with the pin setup in README.md, then in main.c add:
 *
 *   USER CODE BEGIN Includes   ->  #include "app.h"
 *   USER CODE BEGIN 2          ->  app_init();
 *   USER CODE BEGIN 3 (inside while(1)) -> app_loop();
 */
#ifndef APP_H
#define APP_H

#include "main.h"

void app_init(void);
void app_loop(void);

#endif
