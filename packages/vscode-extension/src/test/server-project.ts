import {createRegistryView} from '@ts7-lit-analyzer/analyzer-core';
import type {ServerProject} from '@ts7-lit-analyzer/analyzer-core/server';

export const unexpectedStylesheets = {
  async openStylesheetProject() {
    throw new Error('Unexpected stylesheet project');
  },
  async refreshStylesheetProject() {
    throw new Error('Unexpected stylesheet refresh');
  },
};

export const project = {id: 'app', currentDirectory: '/app'};

export function view(generation = 1) {
  return createRegistryView({
    project,
    snapshotId: 'snapshot',
    generation,
    components: [],
    issues: [],
    containsOverlays: false,
    overlayFiles: [],
  });
}

export function candidate(
  sources = new Map<string, string>()
): ServerProject & {disposed: number} {
  const snapshot = view();
  return {
    disposed: 0,
    inputs: () => undefined,
    current: () => snapshot,
    async verifyProjectInputs() {
      throw new Error('Unexpected config verification');
    },
    async resolveDefinition() {
      throw new Error('Unexpected definition request');
    },
    async verifyLocations() {
      throw new Error('Unexpected navigation verification');
    },
    async sourceText(file) {
      return sources.get(file);
    },
    async dispose() {
      this.disposed++;
    },
    async stylesheetParts() {
      throw new Error('Unexpected stylesheet query');
    },
    templates: {
      async formatHtml() {
        throw new Error('Unexpected HTML formatting request');
      },
      async renameTag() {
        throw new Error('Unexpected tag rename');
      },
      async closingTag() {
        throw new Error('Unexpected tag closing request');
      },
      async documentColors() {
        return [];
      },
      async colorPresentations() {
        return [];
      },
      isMarkupDocumentationCurrent: () => true,
      async projectEdits() {
        throw new Error('Unexpected edit projection');
      },
      async analyzeFiles(files, options) {
        return Promise.all(
          files.map((file) => this.analyzeFile(file, options))
        );
      },
      async analyzeFile(fileName) {
        return {
          fileName,
          projectId: project.id,
          snapshotId: snapshot.snapshotId,
          generation: snapshot.generation,
          diagnostics: [],
          issues: [],
          documents: [],
          cssDocuments: [],
        };
      },
      async complete() {
        return [];
      },
      async hover() {
        return undefined;
      },
      async definition() {
        return undefined;
      },
      async indexFile() {
        throw new Error('Unexpected markup index request');
      },
      async codeActions() {
        throw new Error('Unexpected markup action request');
      },
      async hoverProperty() {
        return undefined;
      },
      async definitionProperty() {
        return undefined;
      },
      async completeProperties() {
        return [];
      },
      current: () => undefined,
    },
  };
}
