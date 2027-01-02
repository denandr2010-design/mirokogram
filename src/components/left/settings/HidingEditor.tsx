import { memo, useEffect } from '../../../lib/teact/teact';

import {
  describeException, editGhostException, getGhostExceptions, subscribeToGhostExceptions,
} from '../../../plugins/ghostExceptions';
import { getEditedCount } from '../../../plugins/messageEdits';
import {
  askToClearEdits, editFilter, editPerson, getHiding, type HiddenPerson, subscribeToHiding,
} from '../../../plugins/messageTools';

import useForceUpdate from '../../../hooks/useForceUpdate';
import useLastCallback from '../../../hooks/useLastCallback';

import Island, { IslandDescription, IslandTitle } from '../../gili/layout/Island';
import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';

function describePerson({ inGroups, dialog }: HiddenPerson) {
  if (inGroups && dialog) return 'Скрыт в группах, диалог убран';
  return dialog ? 'Диалог убран' : 'Скрыт в группах';
}

const HidingEditor = () => {
  const forceUpdate = useForceUpdate();
  useEffect(() => subscribeToHiding(forceUpdate), [forceUpdate]);
  useEffect(() => subscribeToGhostExceptions(forceUpdate), [forceUpdate]);

  const { filters, people } = getHiding();
  const shownPeople = Object.entries(people);
  const exceptions = Object.entries(getGhostExceptions());
  const editedCount = getEditedCount();

  const handleClearEdits = useLastCallback(async () => {
    await askToClearEdits();
    forceUpdate();
  });

  return (
    <>
      <IslandTitle>Призрак в отдельных чатах</IslandTitle>
      {Boolean(exceptions.length) && (
        <Island>
          {exceptions.map(([id, exception]) => (
            <Row
              key={id}
              before={<RowIcon name="eye-crossed" color="gray" />}
              title={exception.name}
              subtitle={describeException(exception)}
              dividerInset={RowDividerInset.IconCompact}
              onClick={() => editGhostException(id, exception.name)}
            />
          ))}
        </Island>
      )}
      <IslandDescription>
        {exceptions.length ? 'Нажми на чат, чтобы поменять.' : 'Пока нет.'}
        {' '}
        Чтобы добавить чат, открой его, нажми на три точки и выбери «Призрак в этом чате».
      </IslandDescription>

      <IslandTitle>Фильтры</IslandTitle>
      <Island>
        {filters.map((pattern, index) => (
          <Row
            key={pattern}
            before={<RowIcon name="search" color="gray" />}
            title={pattern}
            dividerInset={RowDividerInset.IconCompact}
            onClick={() => editFilter(index)}
          />
        ))}
        <Row
          before={<RowIcon name="add" color="blue" />}
          title="Добавить фильтр"
          dividerInset={RowDividerInset.IconCompact}
          onClick={() => editFilter()}
        />
      </Island>
      <IslandDescription>
        Входящие сообщения, которые подходят под фильтр, пропадают из чата. Когда Mirokogram закрыт, уведомления о них
        всё равно придут.
      </IslandDescription>

      <IslandTitle>Теневой бан</IslandTitle>
      {Boolean(shownPeople.length) && (
        <Island>
          {shownPeople.map(([id, person]) => (
            <Row
              key={id}
              before={<RowIcon name="user" color="red" />}
              title={person.name}
              subtitle={describePerson(person)}
              dividerInset={RowDividerInset.IconCompact}
              onClick={() => editPerson(id, person.name)}
            />
          ))}
        </Island>
      )}
      <IslandDescription>
        {shownPeople.length ? 'Нажми на человека, чтобы вернуть его.' : 'Пока никого.'}
        {' '}
        Чтобы скрыть человека, зажми его сообщение и выбери «Теневой бан».
      </IslandDescription>

      {Boolean(editedCount) && (
        <Island>
          <Row
            before={<RowIcon name="delete" color="red" />}
            title="Стереть историю правок"
            after={editedCount}
            dividerInset={RowDividerInset.IconCompact}
            onClick={handleClearEdits}
          />
        </Island>
      )}
    </>
  );
};

export default memo(HidingEditor);
