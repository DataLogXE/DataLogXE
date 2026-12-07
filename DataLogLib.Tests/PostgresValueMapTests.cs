/*
DataLogXE - A simple and high performance data logger.
Copyright (C) 2026 datalogxe@gmail.com

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
GNU General Public License for more details.

You should have received a copy of the GNU General Public License
along with this program.  If not, see <http://www.gnu.org/licenses/>.
*/

using DataLogLib.Models;
using DataLogLib.Services;
using Xunit;

namespace DataLogLib.Tests
{
    [Collection(PostgresTestConfiguration.Collection)]
    public class PostgresValueMapTests : IDisposable
    {
        private readonly DataAccessCtrl _access;
        private readonly int _dataSourceId;
        private readonly List<int> _tagIds = [];
        private readonly List<int> _mapIds = [];

        public PostgresValueMapTests()
        {
            if (!PostgresTestConfiguration.IsAvailable)
            {
                return;
            }

            _access = new DataAccessCtrl();
            _access.Init(PostgresTestConfiguration.Create());
            var source = new DataSourceModel
            {
                Name = "valuemap-test-" + Guid.NewGuid().ToString("N"),
                TypeId = 2,
                IsActive = 0,
                Host = "localhost",
                Pass = ""
            };
            _access.DataSourceCreate(source);
            _dataSourceId = source.Id;
            var items = new List<DataTagBrowseImportItem>
            {
                new() { Address = "ns=2;s=A", Name = "A", TypeId = 2 },
                new() { Address = "ns=2;s=B", Name = "B", TypeId = 2 }
            };
            _access.DataTagsSyncFromBrowse(_dataSourceId, 1000, items, null, CancellationToken.None);
            _tagIds.AddRange(_access.DataTagsGetByDataSourceId(_dataSourceId).OrderBy(t => t.Name).Select(t => t.Id));
        }

        public void Dispose()
        {
            if (_access == null)
            {
                return;
            }

            _access.DataTagsSetValueMap(_dataSourceId, _tagIds, null);
            foreach (var id in _mapIds)
            {
                try
                {
                    _access.ValueMapDelete(id);
                }
                catch (KeyNotFoundException)
                {
                    // Deleted by the test
                }
            }

            _access.DataSourceDelete(_dataSourceId);
            _access.Close();
        }

        private int Save(string name, params ValueMapEntryModel[] entries)
        {
            var id = _access.ValueMapSave(new ValueMapModel { Name = name + "-" + Guid.NewGuid().ToString("N"), Entries = [.. entries] });
            _mapIds.Add(id);
            return id;
        }

        private ValueMapModel Get(int id) => _access.ValueMapGetAll().FirstOrDefault(map => map.Id == id);

        [Fact]
        public void Save_stores_the_entries_in_their_order_and_replaces_them()
        {
            if (_access == null)
            {
                return;
            }

            var id = Save(
                "mode",
                new ValueMapEntryModel { From = 1, To = 1, Display = "On", Color = "#00ff00" },
                new ValueMapEntryModel { From = 0, To = 0, Display = "Off", Color = "#ff0000" },
                new ValueMapEntryModel { From = 2.5, To = 9.5, Display = "42", Color = "#0000ff" });

            var map = Get(id);
            Assert.Equal(["On", "Off", "42"], map.Entries.Select(e => e.Display));
            Assert.Equal(2.5, map.Entries[2].From);
            Assert.Equal(9.5, map.Entries[2].To);
            Assert.Equal("#0000ff", map.Entries[2].Color);
            Assert.Equal(0, map.TagCount);

            _access.ValueMapSave(new ValueMapModel
            {
                Id = id,
                Name = map.Name + "-renamed",
                Entries = [new ValueMapEntryModel { From = 7, To = 7, Display = "Seven", Color = "#123456" }]
            });

            map = Get(id);
            Assert.EndsWith("-renamed", map.Name);
            Assert.Equal(["Seven"], map.Entries.Select(e => e.Display));
        }

        [Fact]
        public void Save_refuses_a_second_table_with_the_name()
        {
            if (_access == null)
            {
                return;
            }

            var id = Save("unique");
            var name = Get(id).Name;

            var ex = Assert.Throws<InvalidOperationException>(
                () => _access.ValueMapSave(new ValueMapModel { Name = name.ToUpperInvariant() }));
            Assert.Contains("already exists", ex.Message);
            Assert.Throws<KeyNotFoundException>(() => _access.ValueMapSave(new ValueMapModel { Id = int.MaxValue, Name = "missing" }));
        }

        [Fact]
        public void A_data_tag_takes_a_table_and_gives_it_back()
        {
            if (_access == null)
            {
                return;
            }

            var id = Save("assign");

            Assert.Equal(2, _access.DataTagsSetValueMap(_dataSourceId, _tagIds, id));
            Assert.Equal(2, Get(id).TagCount);
            Assert.Equal(
                _tagIds.Select(tagId => (tagId, id)),
                _access.DataTagValueMapsGet(_tagIds));
            Assert.Contains((_tagIds[0], id), _access.DataTagValueMapsGet());

            Assert.Equal(1, _access.DataTagsSetValueMap(_dataSourceId, [_tagIds[0]], null));
            Assert.Equal([(_tagIds[1], id)], _access.DataTagValueMapsGet(_tagIds));

            // A data tag of another data source is not changed
            Assert.Equal(0, _access.DataTagsSetValueMap(_dataSourceId + 100000, [_tagIds[1]], null));
            Assert.Throws<KeyNotFoundException>(() => _access.DataTagsSetValueMap(_dataSourceId, _tagIds, int.MaxValue));
        }

        [Fact]
        public void Delete_refuses_a_table_that_a_data_tag_uses()
        {
            if (_access == null)
            {
                return;
            }

            var id = Save("used");
            _access.DataTagsSetValueMap(_dataSourceId, _tagIds, id);

            var ex = Assert.Throws<InvalidOperationException>(() => _access.ValueMapDelete(id));
            Assert.Equal("The mapping table is used by 2 data tags and cannot be deleted.", ex.Message);
            Assert.NotNull(Get(id));

            // A deleted data tag does not hold the table
            _access.DataTagsSetValueMap(_dataSourceId, [_tagIds[1]], null);
            _access.DataTagsUpdateDeleted([_tagIds[0]], 1);
            _access.ValueMapDelete(id);

            Assert.Null(Get(id));
            Assert.Empty(_access.DataTagValueMapsGet(_tagIds));
            Assert.Throws<KeyNotFoundException>(() => _access.ValueMapDelete(id));
        }
    }
}
