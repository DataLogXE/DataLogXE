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

using DataLogLib.Services.DataAccess;
using Xunit;

namespace DataLogLib.Tests
{
    /// <summary>
    /// The data tag filter: "contains", wildcards and the ^ anchors like datalog-ui/src/textFilter.ts.
    /// </summary>
    public class DataTagNameFilterTests
    {
        [Theory]
        [InlineData("current", "motor.currentPerc", true)]
        [InlineData("current^", "motor.current", true)]
        [InlineData("current^", "motor.currentPerc", false)]
        [InlineData("CURRENT^", "motor.current", true)]
        [InlineData("^motor", "motor.current", true)]
        [InlineData("^current", "motor.current", false)]
        [InlineData("^motor.current^", "motor.current", true)]
        [InlineData("^motor.current^", "motor.currentPerc", false)]
        [InlineData("^mot*rent^", "motor.current", true)]
        [InlineData("cur?ent^", "motor.currentPerc", false)]
        [InlineData("^", "motor.current", true)]
        [InlineData("^^", "motor.current", true)]
        public void Matches_names(string q, string name, bool expected)
        {
            Assert.Equal(expected, DataTagNameFilter.Parse(q).Matches(name));
        }

        [Theory]
        [InlineData("12", 3125, true)]
        [InlineData("^12", 3125, false)]
        [InlineData("^31", 3125, true)]
        [InlineData("25^", 3125, true)]
        [InlineData("^3125^", 3125, true)]
        [InlineData("^312^", 3125, false)]
        public void MatchesId_uses_the_anchors(string q, int id, bool expected)
        {
            Assert.Equal(expected, DataTagNameFilter.Parse(q).MatchesId(id));
        }
    }
}
