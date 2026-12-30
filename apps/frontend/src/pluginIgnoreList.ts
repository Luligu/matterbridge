/**
 * @file apps/frontend/src/pluginIgnoreList.ts
 * @description List of plugins to hide from search and install.
 * @author Luca Liguori
 * @created 2026-06-26
 * @version 1.0.0
 * @license Apache-2.0
 *
 * Copyright 2026, 2027, 2028 Luca Liguori.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// Plugins to hide from search/install: invalid names, templates, placeholders and abandoned packages.
export const pluginIgnoreList = [
  'matterbridge-', // invalid name
  'matterbridge-plugin-template', // standard template repository - someone published on hist name!!!!!!!
  'matterbridge-dyson', // my package
  'matterbridge-tuya', // my package
  'matterbridge-matter', // my package
  'matterbridge-automations', // my package
  'matterbridge-securitysystem', // empty place holder
  'matterbridge-adapter', // 5 years ago
];
